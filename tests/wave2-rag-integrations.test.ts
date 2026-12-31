import "dotenv/config";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { canAccessContent } from "@/lib/permissions";
import {
  extractArticleText,
  extractDocumentText,
  extractPageText,
  RagExtractError,
} from "@/lib/rag/extract";
import { composeDocumentIndexText, reindexPage } from "@/lib/rag/index-item";
import { searchRagChunks } from "@/lib/rag/search";
import { answerChat } from "@/lib/rag/chat";
import {
  formatGeminiErrorCzech,
  GeminiConfigError,
  liveGeminiAdapter,
} from "@/lib/adapters/gemini";
import { parseIcsEvents } from "@/lib/adapters/calendar/ics";
import { buildCalendarCacheKeys, defaultCalendarRange } from "@/lib/adapters/calendar";
import { mapGoogleEvent } from "@/lib/adapters/calendar/google";
import {
  giritonCacheKeys,
  loadAttendanceToday,
} from "@/lib/adapters/giriton";
import { liveGiritonAdapter } from "@/lib/adapters/giriton/live";
import { writeCacheJson } from "@/lib/adapters/cache";
import { getRedis } from "@/lib/redis";
import { parseAttendanceYearMonth } from "@/features/attendance/attendance-service";
import { updatePage } from "@/features/pages/page-service";
import { moveContentToTrash, restoreContentFromTrash } from "@/features/admin/trash-service";
import { resolveTimeZone } from "@/lib/prague-time";
import { buildStoredZip, samplePdf } from "./rag-fixtures";
import { encode } from "next-auth/jwt";
import { createRedisSession, sessionCookieName } from "@/lib/current-user";
import { POST as chatPost } from "@/app/api/v1/chat/route";

const execFileAsync = promisify(execFile);
const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  vi.restoreAllMocks();
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) {
      delete process.env[key];
    }
  }
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (key === "NODE_ENV") {
      continue;
    }
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

async function loadIdentity(email: string): Promise<CurrentUser> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    throw new Error(`Chybí testovací identita ${email}`);
  }
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    groups: user.groups.map((membership) => ({
      category: membership.group.category,
      code: membership.group.code,
      isActive: membership.group.isActive,
    })),
    editorPermissions: user.editorPermissions,
  };
}

function twoPagePdf(): Buffer {
  const s1 = "BT /F1 12 Tf 40 100 Td (Strana jedna) Tj ET";
  const s2 = "BT /F1 12 Tf 40 100 Td (Strana dva) Tj ET";
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${s1.length} >> stream\n${s1}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    "6 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 7 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `7 0 obj << /Length ${s2.length} >> stream\n${s2}\nendstream endobj\n`,
  ];
  let body = "%PDF-1.1\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(body.length);
    body += object;
  }
  const xrefStart = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    body += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}

function multiRowXlsx(rowCount: number): Buffer {
  const wb = XLSX.utils.book_new();
  const rows = Array.from({ length: rowCount }, (_, index) => [`Radek ${index + 1}`, `Hodnota ${index + 1}`]);
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, sheet, "Data");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

describe("Vlna 2: Page v RAG, ABAC, ModuleConfig a CHECK constraint", () => {
  it("indexuje publikovanou stránku, skryje DRAFT/ARCHIVED/koš, vypnutý modul pages i cizí ABAC a podporuje trash/restore", async () => {
    process.env.GEMINI_MODE = "mock";
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    const t5 = await loadIdentity("t5@intraweb.local");

    const uniqueToken = `W2PAGETOKEN${Date.now()}`;
    const slug = `wave2-rag-page-${Date.now()}`;
    const didGroup = await prisma.groupDefinition.findUnique({
      where: { category_code: { category: "division", code: "DID" } },
    });
    const zlinGroup = await prisma.groupDefinition.findUnique({
      where: { category_code: { category: "location", code: "ZLIN_ZA_DVOREM" } },
    });
    if (!didGroup || !zlinGroup) {
      throw new Error("Chybí skupiny DID nebo ZLIN_ZA_DVOREM.");
    }

    const page = await prisma.page.create({
      data: {
        title: `Testovací stránka ${uniqueToken}`,
        slug,
        body: [
          {
            type: "paragraph",
            content: [{ type: "text", text: `Obsah testovací stránky ${uniqueToken} pro DID Zlín.`, styles: {} }],
          },
        ],
        status: "DRAFT",
        authorId: t5.id,
      },
    });
    await prisma.contentAudience.createMany({
      data: [
        { entityType: "PAGE", entityId: page.id, groupId: didGroup.id },
        { entityType: "PAGE", entityId: page.id, groupId: zlinGroup.id },
      ],
    });

    let hadPagesModuleRow = false;
    let originalPagesEnabled = true;

    try {
      const existingPagesMod = await prisma.moduleConfig.findUnique({ where: { moduleKey: "pages" } });
      if (existingPagesMod) {
        hadPagesModuleRow = true;
        originalPagesEnabled = existingPagesMod.enabled;
      }

      // 1. DRAFT se neindexuje
      const draftRes = await reindexPage(page.id);
      expect(draftRes.skipped).toBe(true);
      expect(await prisma.documentChunk.count({ where: { pageId: page.id } })).toBe(0);

      // 2. Publikace přes updatePage automaticky zaindexuje stránku
      const published = await updatePage({ user: t5, id: page.id, status: "PUBLISHED" });
      expect(published.ok).toBe(true);
      expect(await prisma.documentChunk.count({ where: { pageId: page.id } })).toBeGreaterThan(0);

      // 3. T1 (DID + ZLIN_ZA_DVOREM) najde stránku s /stranky/[slug] a popiskem Stránka; T3 (DID + BRNO) ji nevidí
      const t1Hits = await searchRagChunks({ user: t1, query: uniqueToken });
      const t3Hits = await searchRagChunks({ user: t3, query: uniqueToken });
      const matchedPage = t1Hits.find((hit) => hit.pageId === page.id);
      expect(matchedPage).toBeTruthy();
      expect(matchedPage?.href).toBe(`/stranky/${slug}`);
      expect(matchedPage?.sourceLabel).toBe("Stránka");
      expect(t3Hits.some((hit) => hit.pageId === page.id)).toBe(false);

      // 4. Aktivní filtr štítků vyloučí stránky bez chyby dotazu
      const tagFiltered = await searchRagChunks({ user: t1, query: uniqueToken, tagSlugs: ["neexistujici-stitek-w2"] });
      expect(tagFiltered.some((hit) => hit.pageId === page.id)).toBe(false);

      // 5. Vypnutý modul pages skryje chunky stránek
      await prisma.moduleConfig.upsert({
        where: { moduleKey: "pages" },
        update: { enabled: false },
        create: { moduleKey: "pages", enabled: false, sortOrder: 99 },
      });
      const disabledHits = await searchRagChunks({ user: t1, query: uniqueToken });
      expect(disabledHits.some((hit) => hit.pageId === page.id)).toBe(false);
      await prisma.moduleConfig.update({ where: { moduleKey: "pages" }, data: { enabled: true } });

      // 6. Přesun do koše odstraní chunky, obnova je vrátí
      const trashed = await moveContentToTrash({ user: t5, entityType: "PAGE", id: page.id });
      expect(trashed.ok).toBe(true);
      expect(await prisma.documentChunk.count({ where: { pageId: page.id } })).toBe(0);

      const restored = await restoreContentFromTrash({ user: t5, entityType: "PAGE", id: page.id });
      expect(restored.ok).toBe(true);
      expect(await prisma.documentChunk.count({ where: { pageId: page.id } })).toBeGreaterThan(0);

      // 7. Archivace odstraní chunky
      const archived = await updatePage({ user: t5, id: page.id, status: "ARCHIVED" });
      expect(archived.ok).toBe(true);
      expect(await prisma.documentChunk.count({ where: { pageId: page.id } })).toBe(0);
    } finally {
      if (hadPagesModuleRow) {
        await prisma.moduleConfig.update({ where: { moduleKey: "pages" }, data: { enabled: originalPagesEnabled } });
      } else {
        await prisma.moduleConfig.deleteMany({ where: { moduleKey: "pages" } });
      }
      await prisma.documentChunk.deleteMany({ where: { pageId: page.id } });
      await prisma.contentAudience.deleteMany({ where: { entityType: "PAGE", entityId: page.id } });
      await prisma.page.deleteMany({ where: { id: page.id } });
    }
  });

  it("CHECK constraint DocumentChunk_one_source_chk odmítne 0 i 2+ vlastníků", async () => {
    const article = await prisma.article.findFirst({ select: { id: true } });
    const page = await prisma.page.findFirst({ select: { id: true } });
    if (!article || !page) {
      throw new Error("Chybí ukázkový článek nebo stránka pro test CHECK constraintu.");
    }

    // 0 vlastníků -> selže
    await expect(
      prisma.documentChunk.create({
        data: {
          chunkIndex: 9991,
          content: "neplatny chunk 0",
          tokenCount: 3,
        },
      }),
    ).rejects.toThrow(/DocumentChunk_one_source_chk|check constraint/i);

    // 2 vlastníci (articleId + pageId) -> selže
    await expect(
      prisma.documentChunk.create({
        data: {
          articleId: article.id,
          pageId: page.id,
          chunkIndex: 9992,
          content: "neplatny chunk 2",
          tokenCount: 3,
        },
      }),
    ).rejects.toThrow(/DocumentChunk_one_source_chk|check constraint/i);
  });
});

describe("Vlna 2: Potlačení nerelevantních zdrojů a Archiv firemních akcí 2019", () => {
  it("nesouvisející dotaz vrátí prázdné citations bez C0 — bez cílení; dotaz na akci 2019 najde /stranky/archiv-firemnich-akci", async () => {
    process.env.GEMINI_MODE = "mock";
    const t5 = await loadIdentity("t5@intraweb.local");

    const existingArchive = await prisma.page.findUnique({ where: { slug: "archiv-firemnich-akci" } });
    let createdPageId: string | null = null;
    if (!existingArchive) {
      const created = await prisma.page.create({
        data: {
          title: "Archiv firemních akcí",
          slug: "archiv-firemnich-akci",
          status: "PUBLISHED",
          publishedAt: new Date(),
          authorId: t5.id,
          body: [
            { type: "heading", props: { level: 2 }, content: [{ type: "text", text: "2019", styles: {} }] },
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Firemní akce v roce 2019: Letní teambuilding na Lipně a podzimní konference Monet+.",
                  styles: {},
                },
              ],
            },
          ],
        },
      });
      createdPageId = created.id;
      await reindexPage(created.id);
    } else {
      await reindexPage(existingArchive.id);
    }

    try {
      const unrelated = await answerChat({
        user: t5,
        message: "Jaký je tajný recept na fialovou kometu z planety Neptun v roce 2899?",
      });
      expect(unrelated.sources).toEqual([]);
      expect(unrelated.citations).toEqual([]);
      expect(unrelated.chunkIds).toEqual([]);
      expect(unrelated.text).not.toContain("Zdroje:");
      expect(unrelated.text).not.toContain("C0");

      const relevant = await answerChat({
        user: t5,
        message: "Jaká firemní akce proběhla v roce 2019?",
      });
      expect(relevant.citations.length).toBeGreaterThan(0);
      expect(relevant.citations.some((src) => src.href === "/stranky/archiv-firemnich-akci" && src.kind === "page")).toBe(
        true,
      );
      expect(relevant.text).toContain("/stranky/archiv-firemnich-akci");
    } finally {
      if (createdPageId) {
        await prisma.documentChunk.deleteMany({ where: { pageId: createdPageId } });
        await prisma.page.deleteMany({ where: { id: createdPageId } });
      }
    }
  });
});

describe("Vlna 2: Gemini live adaptér (#8, #9) — bez duplicity, batching, retry, 503, české chyby", () => {
  it("chat() posílá RAG kontext jen jednou (ne v systemInstruction) a vrací jen skutečně použité chunk IDs", async () => {
    process.env.GEMINI_MODE = "live";
    process.env.GEMINI_API_KEY = "test-secret-key-w2";
    process.env.GEMINI_CHAT_MODEL = "gemini-3.5-flash-lite";
    process.env.GEMINI_EMBEDDING_MODEL = "gemini-embedding-2";

    const capturedBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = vi.fn(async (_url, init) => {
      const bodyText = typeof init?.body === "string" ? init.body : "";
      capturedBodies.push(JSON.parse(bodyText) as Record<string, unknown>);
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: "model",
                parts: [
                  {
                    text: JSON.stringify({
                      answer: "Podle archivu šlo o letní teambuilding.",
                      found: true,
                      usedChunkIndices: [2, 99],
                    }),
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 24 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const result = await liveGeminiAdapter.chat({
      system: "Jste firemní asistent.",
      messages: [{ role: "user", content: "Jaká akce byla?" }],
      contextChunks: [
        { chunkId: "chunk-1", title: "C0 — bez cílení", href: "/aktuality/c0", content: "UNIKATNI_CHUNK_A" },
        { chunkId: "chunk-2", title: "Stránka: Archiv", href: "/stranky/archiv", content: "UNIKATNI_CHUNK_B" },
      ],
    });

    expect(capturedBodies).toHaveLength(1);
    const reqBody = capturedBodies[0]!;
    const systemText = JSON.stringify(reqBody.systemInstruction ?? "");
    const contentsText = JSON.stringify(reqBody.contents ?? "");
    expect(systemText).not.toContain("UNIKATNI_CHUNK_A");
    expect(systemText).not.toContain("UNIKATNI_CHUNK_B");
    expect(contentsText.split("UNIKATNI_CHUNK_B").length - 1).toBe(1);
    expect(result.usedChunkIds).toEqual(["chunk-2"]);
    expect(result.notFound).toBe(false);
  });

  it("embed() dělá batching, posílá taskType bez prefixu v textu, provede 1× retry a chybu mapuje na GeminiConfigError / 503", async () => {
    process.env.GEMINI_MODE = "live";
    process.env.GEMINI_API_KEY = "test-secret-key-w2";
    process.env.GEMINI_CHAT_MODEL = "gemini-3.5-flash-lite";
    process.env.GEMINI_EMBEDDING_MODEL = "gemini-embedding-2";
    process.env.GEMINI_EMBED_BATCH_SIZE = "2";
    process.env.GEMINI_RETRY_DELAY_MS = "1";

    const fakeVector = Array.from({ length: 768 }, () => 0.1);
    let callCount = 0;
    const seenPayloads: string[] = [];

    globalThis.fetch = vi.fn(async (_url, init) => {
      callCount += 1;
      const bodyStr = typeof init?.body === "string" ? init.body : "";
      seenPayloads.push(bodyStr);
      if (callCount === 1) {
        return new Response(JSON.stringify({ error: { code: 503, message: "Temporary unavailable" } }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        });
      }
      const parsed = JSON.parse(bodyStr) as { requests?: unknown[] };
      const count = Array.isArray(parsed.requests) ? parsed.requests.length : 1;
      return new Response(
        JSON.stringify({
          embeddings: Array.from({ length: count }, () => ({ values: fakeVector })),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const vectors = await liveGeminiAdapter.embed(["prvni text", "druhy text", "treti text"], "document");
    expect(vectors).toHaveLength(3);
    // 1. dávka (2 texty): 1× fail + 1× retry = 2 volání; 2. dávka (1 text): 1 volání => celkem 3 volání
    expect(callCount).toBe(3);
    const combinedPayloads = seenPayloads.join("\n");
    expect(combinedPayloads).toContain("RETRIEVAL_DOCUMENT");
    expect(combinedPayloads).not.toContain("title: none | text:");

    // Trvalá chyba 402 -> GeminiConfigError + HTTP 503 v /api/v1/chat (ne 500)
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          error: { code: 402, status: "RESOURCE_EXHAUSTED", message: "Prepayment credit exhausted" },
        }),
        { status: 402, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    await expect(liveGeminiAdapter.embed(["dotaz"], "query")).rejects.toBeInstanceOf(GeminiConfigError);

    const t5 = await loadIdentity("t5@intraweb.local");
    const secret = process.env.AUTH_SECRET;
    if (!secret) {
      throw new Error("Chybí AUTH_SECRET.");
    }
    const sid = await createRedisSession(t5.id);
    const cookieName = sessionCookieName();
    const token = await encode({ token: { sub: t5.id, sid }, secret, salt: cookieName });
    const response = await chatPost(
      new Request("http://localhost/api/v1/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: `${cookieName}=${token}` },
        body: JSON.stringify({ message: "Co je nového?" }),
      }),
    );
    expect(response.status).toBe(503);
    const body = (await response.json()) as { error?: { code?: string; message?: string } };
    expect(body.error?.code).toBe("INTEGRATION_UNAVAILABLE");
    expect(body.error?.message).toMatch(/Vyčerpaný.*kredit Gemini API/i);
    expect(body.error?.message).not.toContain("{");
  });

  it("formatGeminiErrorCzech čistě mapuje 402, 429 a RESOURCE_EXHAUSTED bez syrového JSONu", () => {
    expect(formatGeminiErrorCzech({ status: 402, message: '{"error":"insufficient credit"}' })).toMatch(
      /Vyčerpaný předplacený kredit Gemini API/,
    );
    expect(formatGeminiErrorCzech({ status: 429, message: "RESOURCE_EXHAUSTED: quota exceeded" })).toMatch(
      /Překročen limit dotazů Gemini API/,
    );
    expect(formatGeminiErrorCzech(new Error("API_KEY_INVALID"))).toMatch(/API klíč Gemini byl odmítnut/);
  });
});

describe("Vlna 2: Limity extrakce (#11), metadata dokumentů a BlockNote bloky (#24)", () => {
  it("odmítne PDF nad limit stran, XLSX nad limit řádků a ZIP nad dekompresní limit", async () => {
    process.env.RAG_PDF_MAX_PAGES = "1";
    await expect(
      extractDocumentText({
        fileName: "dve-strany.pdf",
        mimeType: "application/pdf",
        bytes: twoPagePdf(),
      }),
    ).rejects.toThrow(RagExtractError);

    process.env.RAG_PDF_MAX_PAGES = "10";
    const okPdf = await extractDocumentText({
      fileName: "jedna-strana.pdf",
      mimeType: "application/pdf",
      bytes: samplePdf("Jedna strana OK"),
    });
    expect(okPdf).toContain("Jedna strana OK");

    process.env.RAG_XLSX_MAX_ROWS = "5";
    await expect(
      extractDocumentText({
        fileName: "velka-tabulka.xlsx",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        bytes: multiRowXlsx(8),
      }),
    ).rejects.toThrow(/limit řádků/i);

    process.env.RAG_ZIP_MAX_UNCOMPRESSED_BYTES = "1024";
    const bigZipDocx = buildStoredZip([{ name: "word/document.xml", content: "A".repeat(4000) }]);
    await expect(
      extractDocumentText({
        fileName: "velky.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        bytes: bigZipDocx,
      }),
    ).rejects.toThrow(/limit dekomprese/i);
  });

  it("zahrne title/description/fileName dokumentu a extrahuje file/video/audio bloky z BlockNote", () => {
    const composed = composeDocumentIndexText({
      title: "Směrnice cestovních náhrad",
      description: "Aktuální postup pro vyúčtování služebních cest",
      fileName: "smernice-cesty-2026.pdf",
      extractedText: "Diety se proplácí do 10 dnů.",
    });
    expect(composed).toContain("Směrnice cestovních náhrad");
    expect(composed).toContain("Aktuální postup pro vyúčtování služebních cest");
    expect(composed).toContain("smernice-cesty-2026.pdf");
    expect(composed).toContain("Diety se proplácí");

    const blocks = [
      { type: "file", props: { name: "priloha.pdf", caption: "Rozpis směn" } },
      { type: "video", props: { caption: "Záznam townhallu 2026" } },
      { type: "audio", props: { name: "podcast-hr.mp3", caption: "Rozhovor s vedením" } },
    ];
    const articleText = extractArticleText({ title: "Titulek", perex: "Perex", body: blocks });
    const pageText = extractPageText({ title: "Stránka", body: blocks });
    for (const text of [articleText, pageText]) {
      expect(text).toContain("priloha.pdf");
      expect(text).toContain("Rozpis směn");
      expect(text).toContain("Záznam townhallu 2026");
      expect(text).toContain("Rozhovor s vedením");
    }
  });
});

describe("Vlna 2: Parametrizovaný SQL filtr a GroupDefinition.isActive (#24)", () => {
  it("ignoruje neaktivní cílové skupiny stejně v canAccessContent i v RAG SQL a bezpečně zvládne SQL/LIKE znaky", async () => {
    process.env.GEMINI_MODE = "mock";
    const t3 = await loadIdentity("t3@intraweb.local");
    const t5 = await loadIdentity("t5@intraweb.local");

    // Jednotkový test sjednocení canAccessContent s isActive: false
    const unitResult = canAccessContent({
      user: t3,
      targetGroups: [{ category: "division", code: "INACTIVE_DIV", isActive: false }],
      moduleEnabled: true,
      status: "PUBLISHED",
      view: "reader",
      moduleKey: "pages",
    });
    expect(unitResult).toBe("ALLOW");

    const inactiveCode = `W2_INACTIVE_${Date.now()}`;
    const token = `W2INACTIVEGROUP${Date.now()}`;
    const inactiveGroup = await prisma.groupDefinition.create({
      data: {
        category: "division",
        code: inactiveCode,
        name: "Neaktivní testovací skupina",
        isActive: false,
      },
    });
    const page = await prisma.page.create({
      data: {
        title: `Neaktivní skupina ${token}`,
        slug: `w2-inactive-${Date.now()}`,
        status: "PUBLISHED",
        publishedAt: new Date(),
        authorId: t5.id,
        body: [{ type: "paragraph", content: [{ type: "text", text: `Text ${token} %_ ' --`, styles: {} }] }],
      },
    });
    await prisma.contentAudience.create({
      data: { entityType: "PAGE", entityId: page.id, groupId: inactiveGroup.id },
    });
    await reindexPage(page.id);

    try {
      const hits = await searchRagChunks({ user: t3, query: token });
      expect(hits.some((hit) => hit.pageId === page.id)).toBe(true);

      // SQL injection / LIKE wildcard znaky nezpůsobí pád ani nechtěný match všeho
      const weirdHits = await searchRagChunks({ user: t3, query: "'; DROP TABLE \"Page\"; -- %%" });
      expect(Array.isArray(weirdHits)).toBe(true);
    } finally {
      await prisma.documentChunk.deleteMany({ where: { pageId: page.id } });
      await prisma.contentAudience.deleteMany({ where: { entityType: "PAGE", entityId: page.id } });
      await prisma.page.deleteMany({ where: { id: page.id } });
      await prisma.groupDefinition.deleteMany({ where: { id: inactiveGroup.id } });
    }
  });
});

describe("Vlna 2: ICS parser (#15), Kalendář, Google Calendar a Giriton (#25)", () => {
  it("ICS filtruje STATUS:CANCELLED, mapuje Windows TZID bez RangeError a rozbalí RRULE s EXDATE", () => {
    expect(resolveTimeZone("Central Europe Standard Time")).toBe("Europe/Prague");
    expect(resolveTimeZone("Neznama/Exchange Zona")).toBe("Europe/Prague");

    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "UID:cancelled-1",
      "STATUS:CANCELLED",
      "DTSTART;TZID=Central Europe Standard Time:20260610T090000",
      "DTEND;TZID=Central Europe Standard Time:20260610T100000",
      "SUMMARY:Zrušená porada",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:win-tz-1",
      "DTSTART;TZID=\"Central Europe Standard Time\":20260610T100000",
      "DTEND;TZID=\"Central Europe Standard Time\":20260610T110000",
      "SUMMARY:Porada v Praze",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:unknown-tz-1",
      "DTSTART;TZID=Nonexistent/Mars_Time:20260611T080000",
      "DTEND;TZID=Nonexistent/Mars_Time:20260611T090000",
      "SUMMARY:Neznámá zóna",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:weekly-standup",
      "DTSTART;TZID=Europe/Prague:20260601T090000",
      "DTEND;TZID=Europe/Prague:20260601T093000",
      "RRULE:FREQ=WEEKLY;COUNT=4",
      "EXDATE;TZID=Europe/Prague:20260608T090000",
      "SUMMARY:Týdenní standup",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const events = parseIcsEvents(ics, {
      from: new Date("2026-06-01T00:00:00.000Z"),
      to: new Date("2026-06-30T23:59:59.000Z"),
    });

    expect(events.some((event) => event.id === "cancelled-1")).toBe(false);
    const pragueMeeting = events.find((event) => event.id === "win-tz-1");
    expect(pragueMeeting?.startsAt).toBe("2026-06-10T08:00:00.000Z"); // 10:00 CEST = 08:00 UTC
    expect(events.some((event) => event.id === "unknown-tz-1")).toBe(true);

    const standups = events.filter((event) => event.title === "Týdenní standup");
    // 4 výskyty (1., 8., 15., 22. června) minus 1 EXDATE (8. června) = 3 výskyty
    expect(standups).toHaveLength(3);
    expect(standups.some((event) => event.startsAt.startsWith("2026-06-08"))).toBe(false);
  });

  it("Kalendář zaokrouhlí Redis klíče a Google all-day událost převede do Europe/Prague", () => {
    const tA = new Date("2026-06-15T10:01:12.123Z");
    const tB = new Date("2026-06-15T10:04:45.987Z");
    const keysA = buildCalendarCacheKeys("ICS", defaultCalendarRange(tA));
    const keysB = buildCalendarCacheKeys("ICS", defaultCalendarRange(tB));
    expect(keysA.freshKey).toBe(keysB.freshKey);
    expect(keysA.staleKey).toBe(keysB.staleKey);
    expect(keysA.freshKey).not.toBe(keysA.staleKey);

    const allDay = mapGoogleEvent({
      id: "g-allday-1",
      summary: "Celofiremní volno",
      start: { date: "2026-07-06" },
      end: { date: "2026-07-07" },
    });
    expect(allDay?.allDay).toBe(true);
    // 2026-07-06 00:00 Europe/Prague (CEST = UTC+2) => 2026-07-05T22:00:00.000Z
    expect(allDay?.startsAt).toBe("2026-07-05T22:00:00.000Z");
  });

  it("Giriton validuje year/month, dělá 1× retry na timeout a při výpadku vrátí stale fallback z Redis", async () => {
    expect(parseAttendanceYearMonth(new URLSearchParams("year=2026&month=6"))).toEqual({
      ok: true,
      year: 2026,
      month: 6,
    });
    expect(parseAttendanceYearMonth(new URLSearchParams("year=1999&month=6")).ok).toBe(false);
    expect(parseAttendanceYearMonth(new URLSearchParams("year=2026&month=13")).ok).toBe(false);
    expect(parseAttendanceYearMonth(new URLSearchParams("year=abc&month=0")).ok).toBe(false);

    // 1× retry na síťový timeout v liveGiritonAdapter
    process.env.GIRITON_MODE = "live";
    process.env.GIRITON_BASE_URL = "https://giriton.example.corp/api";
    process.env.GIRITON_API_TOKEN = "giriton-secret-token";
    process.env.GIRITON_RETRY_DELAY_MS = "1";

    let attempts = 0;
    globalThis.fetch = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        const err = new Error("The operation timed out");
        err.name = "TimeoutError";
        throw err;
      }
      return new Response(
        JSON.stringify({ date: "2026-06-15", status: "PRESENT", arrivedAt: "08:05", leftAt: null }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const retryRes = await liveGiritonAdapter.getTodayStatus("retry-user@intraweb.local");
    expect(attempts).toBe(2);
    expect(retryRes.status).toBe("PRESENT");

    // Stale fallback při výpadku, když fresh klíč vypršel
    const employee = `stale-test-${Date.now()}@intraweb.local`;
    const keys = giritonCacheKeys(`today:${employee}`);
    const redis = await getRedis();
    await redis.del(keys.freshKey);
    await writeCacheJson(
      keys.staleKey,
      {
        employeeExternalId: employee,
        date: "2026-06-15",
        status: "HOME_OFFICE",
        arrivedAt: "08:30",
        leftAt: null,
        source: "giriton",
      },
      300,
    );

    globalThis.fetch = vi.fn(async () => {
      return new Response("upstream down", { status: 503 });
    }) as typeof fetch;

    try {
      const degraded = await loadAttendanceToday(employee);
      expect(degraded.degraded).toBe(true);
      expect(degraded.data.status).toBe("HOME_OFFICE");
      expect(degraded.message).toMatch(/poslední uložený stav/i);
    } finally {
      await redis.del(keys.freshKey);
      await redis.del(keys.staleKey);
    }
  });
});

describe("Vlna 2: onDelete: Restrict a idempotence seed.prod.ts (#26, #27)", () => {
  it("FK onDelete: Restrict zabrání smazání uživatele s ReadReceipt", async () => {
    const article = await prisma.article.findFirst({ select: { id: true } });
    if (!article) {
      throw new Error("Chybí článek pro test onDelete: Restrict.");
    }
    const tempUser = await prisma.user.create({
      data: {
        email: `restrict-test-${randomUUID()}@intraweb.local`,
        name: "Restrict Test",
        role: "USER",
        isActive: true,
      },
    });
    const receipt = await prisma.readReceipt.create({
      data: {
        userId: tempUser.id,
        articleId: article.id,
        articleVersion: 1,
      },
    });

    try {
      await expect(prisma.user.delete({ where: { id: tempUser.id } })).rejects.toThrow(
        /foreign key|ReadReceipt|constraint/i,
      );
    } finally {
      await prisma.readReceipt.deleteMany({ where: { id: receipt.id } });
      await prisma.user.deleteMany({ where: { id: tempUser.id } });
    }
  });

  it("opakovaný běh prisma/seed.prod.ts nepřepíše SiteSettings, DashboardLayout ani deaktivovanou Category", async () => {
    const originalSettings = await prisma.siteSettings.findUnique({ where: { id: 1 } });
    const originalLayout = await prisma.dashboardLayout.findFirst({ where: { scope: "GLOBAL" } });
    const originalCategory = await prisma.category.findUnique({ where: { slug: "hr" } });
    if (!originalSettings || !originalLayout || !originalCategory) {
      throw new Error("Chybí výchozí záznamy SiteSettings / DashboardLayout / Category.");
    }

    const customSiteName = `Custom Prod Name ${Date.now()}`;
    const customWidgets = [{ widgetKey: "latest-news", x: 0, y: 0, w: 12, h: 4, enabled: true }];

    await prisma.siteSettings.update({ where: { id: 1 }, data: { siteName: customSiteName } });
    await prisma.dashboardLayout.update({ where: { id: originalLayout.id }, data: { widgets: customWidgets } });
    await prisma.category.update({ where: { id: originalCategory.id }, data: { isActive: false } });

    try {
      const npxBin = process.platform === "win32" ? "npx.cmd" : "npx";
      await execFileAsync(npxBin, ["tsx", "prisma/seed.prod.ts"], {
        cwd: process.cwd(),
        env: { ...process.env, BOOTSTRAP_ADMIN_EMAIL: "" },
        shell: process.platform === "win32",
      });

      const afterSettings = await prisma.siteSettings.findUnique({ where: { id: 1 } });
      const afterLayout = await prisma.dashboardLayout.findUnique({ where: { id: originalLayout.id } });
      const afterCategory = await prisma.category.findUnique({ where: { id: originalCategory.id } });

      expect(afterSettings?.siteName).toBe(customSiteName);
      expect(afterLayout?.widgets).toEqual(customWidgets);
      expect(afterCategory?.isActive).toBe(false);
    } finally {
      await prisma.siteSettings.update({ where: { id: 1 }, data: { siteName: originalSettings.siteName } });
      await prisma.dashboardLayout.update({
        where: { id: originalLayout.id },
        data: { widgets: originalLayout.widgets as object },
      });
      await prisma.category.update({ where: { id: originalCategory.id }, data: { isActive: originalCategory.isActive } });
    }
  }, 20000);
});
