import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { buildSidebarNav, flattenNavItems } from "@/lib/navigation";
import { MODULE_KEYS } from "@/lib/module-keys";
import { deleteStoredFile } from "@/lib/uploads";
import {
  buildImportBlockNoteBody,
  classifyLinkUrl,
  detectAttachmentHints,
  extractAndClassifyLinks,
} from "@/features/import/import-links";
import {
  enforceSplitStrategy,
  findPossibleDuplicatePage,
  formatGeminiErrorCzech,
  type LoadedImportContext,
} from "@/features/import/import-analyzer";
import { POST as analyzeImportRoute } from "@/app/api/v1/admin/import/analyze/route";
import { POST as commitImportRoute } from "@/app/api/v1/admin/import/commit/route";
import { POST as parseFileRoute } from "@/app/api/v1/admin/import/parse-file/route";
import type {
  AnalyzeImportResponse,
  CommitImportResponse,
} from "@/features/import/import-schema";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const savedEnv = {
  GEMINI_MODE: process.env.GEMINI_MODE,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_CHAT_MODEL: process.env.GEMINI_CHAT_MODEL,
};

const createdPageIds: string[] = [];
const createdArticleIds: string[] = [];
const createdDocumentIds: string[] = [];
const createdDocumentPaths: string[] = [];
const createdAuditActorIds: string[] = [];

async function requireIdentity(email: string): Promise<CurrentUser> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    throw new Error(`Chybí seed identita ${email}.`);
  }
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    groups: user.groups
      .filter((membership) => membership.group.isActive)
      .map((membership) => ({
        category: membership.group.category,
        code: membership.group.code,
        isActive: membership.group.isActive,
      })),
    editorPermissions: user.editorPermissions,
  };
}

function restoreEnv() {
  if (savedEnv.GEMINI_MODE === undefined) {
    delete process.env.GEMINI_MODE;
  } else {
    process.env.GEMINI_MODE = savedEnv.GEMINI_MODE;
  }
  if (savedEnv.GEMINI_API_KEY === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = savedEnv.GEMINI_API_KEY;
  }
  if (savedEnv.GEMINI_CHAT_MODEL === undefined) {
    delete process.env.GEMINI_CHAT_MODEL;
  } else {
    process.env.GEMINI_CHAT_MODEL = savedEnv.GEMINI_CHAT_MODEL;
  }
}

afterEach(async () => {
  authState.user = null;
  restoreEnv();

  if (createdPageIds.length > 0) {
    const ids = [...createdPageIds];
    createdPageIds.length = 0;
    await prisma.page.updateMany({
      where: { id: { in: ids } },
      data: { parentId: null },
    });
    await prisma.contentAudience.deleteMany({
      where: { entityType: "PAGE", entityId: { in: ids } },
    });
    await prisma.page.deleteMany({ where: { id: { in: ids } } });
  }

  if (createdArticleIds.length > 0) {
    const ids = [...createdArticleIds];
    createdArticleIds.length = 0;
    await prisma.documentChunk.deleteMany({ where: { articleId: { in: ids } } });
    await prisma.articleTag.deleteMany({ where: { articleId: { in: ids } } });
    await prisma.contentAudience.deleteMany({
      where: { entityType: "ARTICLE", entityId: { in: ids } },
    });
    await prisma.article.deleteMany({ where: { id: { in: ids } } });
  }

  if (createdDocumentIds.length > 0) {
    const ids = [...createdDocumentIds];
    createdDocumentIds.length = 0;
    const docs = await prisma.document.findMany({
      where: { id: { in: ids } },
      select: { id: true, storagePath: true },
    });
    for (const doc of docs) {
      createdDocumentPaths.push(doc.storagePath);
    }
    await prisma.documentChunk.deleteMany({ where: { documentId: { in: ids } } });
    await prisma.documentTag.deleteMany({ where: { documentId: { in: ids } } });
    await prisma.contentAudience.deleteMany({
      where: { entityType: "DOCUMENT", entityId: { in: ids } },
    });
    await prisma.document.deleteMany({ where: { id: { in: ids } } });
  }

  if (createdDocumentPaths.length > 0) {
    const paths = [...createdDocumentPaths];
    createdDocumentPaths.length = 0;
    for (const storagePath of paths) {
      await deleteStoredFile(storagePath);
    }
  }

  if (createdAuditActorIds.length > 0) {
    const actors = [...new Set(createdAuditActorIds)];
    createdAuditActorIds.length = 0;
    await prisma.auditLog.deleteMany({
      where: {
        actorId: { in: actors },
        action: { in: ["CONTENT_IMPORT_COMMIT", "CONTENT_IMPORT_APPEND"] },
      },
    });
  }
});

describe("Import obsahu — klasifikátor URL, nebezpečné odkazy a připomenutí příloh", () => {
  it("roztřídí Google Docs, Google Drive, externí HTTPS, staré interní URL a BLOCKED_UNSAFE", () => {
    expect(classifyLinkUrl("https://docs.google.com/document/d/abc123/edit")).toMatchObject({
      kind: "GOOGLE_DRIVE_DOC",
      safe: true,
      defaultAction: "keep_with_reminder",
    });
    expect(classifyLinkUrl("https://drive.google.com/drive/folders/xyz789")).toMatchObject({
      kind: "GOOGLE_DRIVE_FOLDER",
      safe: true,
      defaultAction: "keep_with_reminder",
    });
    expect(classifyLinkUrl("https://www.multisport.cz/karta")).toMatchObject({
      kind: "EXTERNAL_HTTPS",
      safe: true,
      defaultAction: "keep",
    });
    expect(classifyLinkUrl("/stary-intranet/benefity/stravenky")).toMatchObject({
      kind: "OLD_INTERNAL",
      safe: true,
    });
    expect(classifyLinkUrl("http://intranet.firma.local/hr/benefity")).toMatchObject({
      kind: "OLD_INTERNAL",
      safe: true,
    });

    for (const unsafe of [
      "javascript:alert(1)",
      "JAVASCRIPT:void(0)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "//evil.example/phish",
    ]) {
      expect(classifyLinkUrl(unsafe)).toMatchObject({
        kind: "BLOCKED_UNSAFE",
        safe: false,
        defaultAction: "remove",
      });
    }
  });

  it("odstraní BLOCKED_UNSAFE z BlockNote bloků a přidá callout připomenutí u Google Docs", () => {
    const markdown = [
      "Podrobnosti najdete v [Pravidlech](https://docs.google.com/document/d/123/edit).",
      "Nebezpečný [klik](javascript:alert(1)) a [data](data:text/html,xss) musí zmizet.",
      "Viz také příloha cenik-benefity.pdf a [IMG].",
    ].join("\n\n");

    const links = extractAndClassifyLinks(markdown);
    expect(links.some((link) => link.kind === "GOOGLE_DRIVE_DOC")).toBe(true);
    expect(links.filter((link) => link.kind === "BLOCKED_UNSAFE")).toHaveLength(2);

    const hints = detectAttachmentHints(markdown);
    expect(hints.some((hint) => hint.includes("cenik-benefity.pdf"))).toBe(true);
    expect(hints.some((hint) => hint.includes("obrázek"))).toBe(true);

    const built = buildImportBlockNoteBody({
      markdown,
      linkDecisions: [
        {
          url: "https://docs.google.com/document/d/123/edit",
          label: "Pravidla",
          action: "keep_with_reminder",
        },
      ],
    });
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    const serialized = JSON.stringify(built.blocks);
    expect(serialized).not.toContain("javascript:");
    expect(serialized).not.toContain("data:text/html");
    expect(serialized).toContain("https://docs.google.com/document/d/123/edit");
    expect(built.blocks.some((block) => block.type === "callout")).toBe(true);
  });

  it("rozpozná podobnou existující stránku (benefity vs. benefity-pro-zamestnance)", () => {
    const duplicate = findPossibleDuplicatePage("Benefity pro zaměstnance", "benefity-pro-zamestnance", [
      { id: "11111111-1111-4111-8111-111111111111", title: "Benefity", slug: "benefity", parentId: null, isHub: true, status: "PUBLISHED" },
      { id: "22222222-2222-4222-8222-222222222222", title: "IT podpora", slug: "it-podpora", parentId: null, isHub: false, status: "PUBLISHED" },
    ]);
    expect(duplicate?.slug).toBe("benefity");
  });
});

describe("Import obsahu — fail-closed oprávnění, navigace a ModuleConfig", () => {
  it("vrací 401 bez session a 403 pro USER i read-only EDITORA bez práva vytvářet/upravovat pages/news", async () => {
    const regularUser = await requireIdentity("t2@intraweb.local");
    const editor = await requireIdentity("t4@intraweb.local");

    authState.user = null;
    const unauthAnalyze = await analyzeImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceText: "# Test" }),
      }),
    );
    expect(unauthAnalyze.status).toBe(401);

    authState.user = regularUser;
    const userAnalyze = await analyzeImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceText: "# Test" }),
      }),
    );
    expect(userAnalyze.status).toBe(403);

    const userCommit = await commitImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [] }),
      }),
    );
    expect(userCommit.status).toBe(403);

    const form = new FormData();
    form.append("file", new File(["# Test"], "test.md", { type: "text/markdown" }));
    const userParse = await parseFileRoute(
      new Request("http://localhost:3000/api/v1/admin/import/parse-file", {
        method: "POST",
        body: form,
      }),
    );
    expect(userParse.status).toBe(403);

    // Editor pouze s canView na pages nemá přístup
    authState.user = {
      ...editor,
      editorPermissions: [
        {
          moduleKey: "pages",
          canView: true,
          canCreate: false,
          canEdit: false,
          canPublish: false,
          canDelete: false,
          canManage: false,
          canMarkMandatory: false,
          canViewReceipts: false,
        },
      ],
    };
    const readOnlyRes = await analyzeImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceText: "# Test" }),
      }),
    );
    expect(readOnlyRes.status).toBe(403);

    // Navigace: USER ani read-only editor nevidí /sprava/import, ADMIN ano
    expect(
      flattenNavItems(buildSidebarNav(regularUser, MODULE_KEYS)).some(
        (item) => item.href === "/sprava/import",
      ),
    ).toBe(false);
    expect(
      flattenNavItems(buildSidebarNav(authState.user, MODULE_KEYS)).some(
        (item) => item.href === "/sprava/import",
      ),
    ).toBe(false);
    const admin = await requireIdentity("t5@intraweb.local");
    expect(
      flattenNavItems(buildSidebarNav(admin, MODULE_KEYS)).some(
        (item) => item.href === "/sprava/import",
      ),
    ).toBe(true);
  });

  it("respektuje vypnutý modul Aktuality (nenabídne NEW_ARTICLE a commit článku vrátí 404 MODULE_DISABLED)", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    authState.user = admin;
    process.env.GEMINI_MODE = "mock";
    process.env.GEMINI_API_KEY = "";

    await prisma.moduleConfig.update({ where: { moduleKey: "news" }, data: { enabled: false } });
    try {
      const analyzeRes = await analyzeImportRoute(
        new Request("http://localhost:3000/api/v1/admin/import/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceText: "# Pozvánka na Den benefitů 15. 5. 2026\n\nAktualita a pozvánka na akci.",
          }),
        }),
      );
      expect(analyzeRes.status).toBe(200);
      const analyzed = (await analyzeRes.json()) as { data: AnalyzeImportResponse };
      expect(analyzed.data.capabilities.newsModuleEnabled).toBe(false);
      expect(analyzed.data.items.some((item) => item.targetType === "NEW_ARTICLE")).toBe(false);

      const commitRes = await commitImportRoute(
        new Request("http://localhost:3000/api/v1/admin/import/commit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: [
              {
                clientId: "art-1",
                targetType: "NEW_ARTICLE",
                title: "QA blokovaná aktualita",
                contentMarkdown: "Obsah",
              },
            ],
          }),
        }),
      );
      expect(commitRes.status).toBe(404);
      const commitPayload = (await commitRes.json()) as { error?: { code?: string } };
      expect(commitPayload.error?.code).toBe("MODULE_DISABLED");
    } finally {
      await prisma.moduleConfig.update({ where: { moduleKey: "news" }, data: { enabled: true } });
    }
  });
});

describe("Import obsahu — MOCK analýza bez klíče, LIVE fail-closed, duplicity, NEW_HUB → podstránka a DRAFT garance", () => {
  it("funguje v MOCK režimu bez GEMINI_API_KEY a v LIVE režimu bez klíče selže fail-closed 503", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    authState.user = admin;

    process.env.GEMINI_MODE = "mock";
    process.env.GEMINI_API_KEY = "";

    const mockRes = await analyzeImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceText: [
            "# QA Import Benefity",
            "Přehled benefitů pro zaměstnance firmy v novém roce.",
            "## Stravenkový paušál",
            "Podmínky najdete v [Google dokumentu](https://docs.google.com/document/d/123/edit) a na /intranet/stravenky.",
            "## MultiSport karta",
            "Složka s návody: https://drive.google.com/drive/folders/abc456. Viz příloha multisport-cenik.pdf.",
          ].join("\n\n"),
        }),
      }),
    );
    expect(mockRes.status).toBe(200);
    expect(mockRes.headers.get("Cache-Control")).toBe("private, no-store");
    const mockData = (await mockRes.json()) as { data: AnalyzeImportResponse };
    expect(mockData.data.mode).toBe("mock");
    expect(mockData.data.items.length).toBeGreaterThanOrEqual(3);

    const hub = mockData.data.items.find((item) => item.targetType === "NEW_HUB");
    expect(hub).toBeDefined();
    const subpages = mockData.data.items.filter(
      (item) => item.suggestedParentTempId === hub?.clientId,
    );
    expect(subpages.length).toBe(2);

    const allLinks = mockData.data.items.flatMap((item) => item.detectedLinks);
    expect(allLinks.some((link) => link.kind === "GOOGLE_DRIVE_DOC")).toBe(true);
    expect(allLinks.some((link) => link.kind === "GOOGLE_DRIVE_FOLDER")).toBe(true);
    expect(allLinks.some((link) => link.kind === "OLD_INTERNAL")).toBe(true);

    // LIVE režim bez klíče nesmí spadnout na mock
    process.env.GEMINI_MODE = "live";
    process.env.GEMINI_API_KEY = "";
    const liveRes = await analyzeImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceText: "# Test live bez klíče" }),
      }),
    );
    expect(liveRes.status).toBe(503);
    const livePayload = (await liveRes.json()) as { error?: { code?: string } };
    expect(livePayload.error?.code).toBe("INTEGRATION_UNAVAILABLE");
  });

  it("odhalí existující stránku Benefity, odmítne uložení BLOCKED_UNSAFE, propojí NEW_HUB → podstránku a uloží vše výhradně jako DRAFT bez RAG indexace", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    authState.user = admin;
    createdAuditActorIds.push(admin.id);
    process.env.GEMINI_MODE = "mock";
    process.env.GEMINI_API_KEY = "";

    // Založ existující publikovanou stránku s unikátním tématem, abychom ověřili detekci duplicity a zákaz přepisu
    const uniqueTopic = `Benefity Katalog ${Date.now()}`;
    const existingBenefits = await prisma.page.create({
      data: {
        title: uniqueTopic,
        slug: `benefity-katalog-${Date.now()}`,
        body: [{ type: "paragraph", content: [{ type: "text", text: "Původní publikovaný obsah", styles: {} }] }],
        status: "PUBLISHED",
        publishedAt: new Date(),
        isHub: true,
        authorId: admin.id,
      },
    });
    createdPageIds.push(existingBenefits.id);

    const analyzeDupRes = await analyzeImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceText: `# ${uniqueTopic} pro zaměstnance\n\nÚvodní text o firemních benefitech a příspěvcích pro zaměstnance.\n\n## Nový benefit\nPopis.`,
        }),
      }),
    );
    expect(analyzeDupRes.status).toBe(200);
    const dupPayload = (await analyzeDupRes.json()) as { data: AnalyzeImportResponse };
    const hubCandidate = dupPayload.data.items.find((item) => item.targetType === "NEW_HUB");
    expect(hubCandidate?.possibleDuplicatePageId).toBe(existingBenefits.id);

    // 1. Odmítnutí uložení BLOCKED_UNSAFE linku při akci keep
    const unsafeCommitRes = await commitImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              clientId: "unsafe-1",
              targetType: "NEW_PAGE",
              title: "QA Nebezpečný odkaz",
              contentMarkdown: "Klik [zde](javascript:alert(1))",
              linkDecisions: [{ url: "javascript:alert(1)", action: "keep" }],
            },
          ],
        }),
      }),
    );
    expect(unsafeCommitRes.status).toBe(422);

    // 2. Úspěšný commit: NEW_HUB → podstránka + NEW_ARTICLE + PDF příloha jako DRAFT
    const category = await prisma.category.findFirstOrThrow({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
    });
    const pdfBytes = new TextEncoder().encode("%PDF-1.4\n% QA import priloha\n");
    const form = new FormData();
    form.append(
      "payload",
      JSON.stringify({
        mode: "mock",
        attachmentCategoryId: category.id,
        items: [
          {
            clientId: "hub-qa-1",
            targetType: "NEW_HUB",
            title: "QA Import Rozcestník Benefity",
            slug: `qa-import-rozcestnik-${Date.now()}`,
            summary: "Přehled benefitů",
            contentMarkdown: "Úvodní text rozcestníku.",
            linkDecisions: [],
          },
          {
            clientId: "sub-qa-1",
            targetType: "NEW_PAGE",
            parentTempId: "hub-qa-1",
            title: "QA Import Podstránka Stravenky",
            slug: `qa-import-stravenky-${Date.now()}`,
            summary: "Stravenkový paušál",
            contentMarkdown:
              "Pravidla: [Google Doc](https://docs.google.com/document/d/999/edit) a starý [odkaz](/intranet/old) a [xss](javascript:alert(1)).",
            linkDecisions: [
              {
                url: "https://docs.google.com/document/d/999/edit",
                label: "Google Doc",
                action: "keep_with_reminder",
              },
              {
                url: "/intranet/old",
                label: "odkaz",
                action: "remove",
              },
              {
                url: "javascript:alert(1)",
                label: "xss",
                action: "remove",
              },
            ],
          },
          {
            clientId: "art-qa-1",
            targetType: "NEW_ARTICLE",
            title: "QA Import Pozvánka Den benefitů",
            slug: `qa-import-den-benefitu-${Date.now()}`,
            summary: "Zveme vás 15. 5. 2026.",
            contentMarkdown: "Dne 15. 5. 2026 proběhne firemní Den benefitů.",
            categoryId: category.id,
            tags: ["Benefity", "Akce"],
            linkDecisions: [],
          },
        ],
      }),
    );
    form.append(
      "attachments",
      new File([pdfBytes], "qa-benefity-cenik.pdf", { type: "application/pdf" }),
    );

    const commitRes = await commitImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/commit", {
        method: "POST",
        body: form,
      }),
    );
    expect(commitRes.status).toBe(201);
    expect(commitRes.headers.get("Cache-Control")).toBe("private, no-store");
    const committed = (await commitRes.json()) as { data: CommitImportResponse };

    for (const p of committed.data.pages) {
      createdPageIds.push(p.id);
    }
    for (const a of committed.data.articles) {
      createdArticleIds.push(a.id);
    }
    for (const d of committed.data.documents) {
      createdDocumentIds.push(d.id);
    }

    expect(committed.data.pages).toHaveLength(2);
    expect(committed.data.articles).toHaveLength(1);
    expect(committed.data.documents).toHaveLength(1);

    const hubPage = committed.data.pages.find((page) => page.clientId === "hub-qa-1");
    const childPage = committed.data.pages.find((page) => page.clientId === "sub-qa-1");
    expect(hubPage?.isHub).toBe(true);
    expect(hubPage?.status).toBe("DRAFT");
    expect(childPage?.parentId).toBe(hubPage?.id);
    expect(childPage?.status).toBe("DRAFT");

    // Ověření přímo v DB: vše je DRAFT, existující stránka Benefity nebyla přepsána, žádné RAG chunky
    const dbHub = await prisma.page.findUnique({ where: { id: hubPage!.id } });
    const dbChild = await prisma.page.findUnique({ where: { id: childPage!.id } });
    const dbArticle = await prisma.article.findUnique({
      where: { id: committed.data.articles[0]!.id },
    });
    const dbDocument = await prisma.document.findUnique({
      where: { id: committed.data.documents[0]!.id },
    });
    const dbExisting = await prisma.page.findUnique({ where: { id: existingBenefits.id } });

    expect(dbHub?.status).toBe("DRAFT");
    expect(dbHub?.publishedAt).toBeNull();
    expect(dbChild?.status).toBe("DRAFT");
    expect(dbChild?.parentId).toBe(hubPage!.id);
    expect(JSON.stringify(dbChild?.body)).not.toContain("javascript:");
    expect(JSON.stringify(dbChild?.body)).not.toContain("/intranet/old");
    expect(JSON.stringify(dbChild?.body)).toContain("https://docs.google.com/document/d/999/edit");

    expect(dbArticle?.status).toBe("DRAFT");
    expect(dbArticle?.publishedAt).toBeNull();
    expect(dbDocument?.status).toBe("DRAFT");
    expect(dbDocument?.publishedAt).toBeNull();

    // Existující publikovaná stránka zůstala nedotčená
    expect(dbExisting?.status).toBe("PUBLISHED");
    expect(JSON.stringify(dbExisting?.body)).toContain("Původní publikovaný obsah");

    // Žádné RAG chunky u konceptů
    const chunkCount = await prisma.documentChunk.count({
      where: {
        OR: [
          { articleId: dbArticle!.id },
          { documentId: dbDocument!.id },
        ],
      },
    });
    expect(chunkCount).toBe(0);

    // AuditLog byl zapsán
    const audit = await prisma.auditLog.findFirst({
      where: { actorId: admin.id, action: "CONTENT_IMPORT_COMMIT" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).not.toBeNull();
  });
});

describe("Import obsahu — české chyby Gemini, strategie dělení, post-validace a APPEND_TO_EXISTING", () => {
  it("překládá chyby Gemini API (402/kredit, 429, 401/403, timeout, ostatní) do krátké češtiny bez syrového JSONu", () => {
    expect(
      formatGeminiErrorCzech({
        status: 402,
        message: '{"error":{"code":402,"status":"RESOURCE_EXHAUSTED","message":"Prepayment credits exhausted"}}',
      }),
    ).toBe("Vyčerpaný předplacený kredit Gemini API — zkontrolujte fakturaci v Google AI Studio.");

    expect(
      formatGeminiErrorCzech(
        new Error('429 RESOURCE_EXHAUSTED: Prepayment credit balance is zero'),
      ),
    ).toBe("Vyčerpaný předplacený kredit Gemini API — zkontrolujte fakturaci v Google AI Studio.");

    expect(formatGeminiErrorCzech({ status: 429, message: "Too Many Requests / quota exceeded" })).toBe(
      "Překročen limit dotazů Gemini API (rate limit / kvóta). Chvíli počkejte a zkuste to znovu.",
    );

    expect(formatGeminiErrorCzech({ status: 403, message: "API_KEY_INVALID" })).toBe(
      "API klíč Gemini byl odmítnut nebo nemá oprávnění.",
    );

    const timeoutErr = new Error("The operation was aborted due to timeout");
    timeoutErr.name = "TimeoutError";
    expect(formatGeminiErrorCzech(timeoutErr)).toContain("GEMINI_TIMEOUT_MS");

    const unknownMsg = formatGeminiErrorCzech(
      new Error('{"error":{"code":500,"detail":"internal secret AIzaSyFakeKey123"}}'),
    );
    expect(unknownMsg).not.toContain("{");
    expect(unknownMsg).not.toContain("AIzaSyFakeKey123");
  });

  it("tvrdá serverová post-validace vynutí SINGLE_PAGE, SUBPAGES_UNDER_PARENT i SPLIT_INTO_EXISTING_PAGES i proti neposlušnému výstupu LLM", () => {
    const pageA = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      title: "Stravenky",
      slug: "stravenky",
      parentId: null,
      isHub: false,
      status: "DRAFT" as const,
    };
    const pageB = {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
      title: "MultiSport",
      slug: "multisport",
      parentId: null,
      isHub: false,
      status: "PUBLISHED" as const,
    };
    const hubParent = {
      id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc3",
      title: "Benefity",
      slug: "benefity",
      parentId: null,
      isHub: true,
      status: "PUBLISHED" as const,
    };

    const fakeContext: LoadedImportContext = {
      pages: [pageA, pageB, hubParent],
      categories: [{ id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd4", slug: "hr", name: "HR" }],
      tags: [{ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5", slug: "benefity", name: "Benefity" }],
      capabilities: {
        canCreatePages: true,
        canEditPages: true,
        canPublishPages: true,
        canCreateNews: true,
        canCreateDocuments: true,
        newsModuleEnabled: true,
        documentsModuleEnabled: true,
      },
      canTargetPages: true,
      canTargetNews: true,
    };

    const baseItem = {
      suggestedParentId: null,
      suggestedParentTempId: null,
      suggestedParentTitle: null,
      possibleDuplicatePageId: null,
      possibleDuplicatePageTitle: null,
      possibleDuplicatePageSlug: null,
      summary: "Shrnutí",
      categoryId: null,
      categoryName: null,
      tags: [],
      confidence: "high" as const,
      reason: "Důvod",
      detectedLinks: [],
      attachmentHints: [],
    };

    // 1. SINGLE_PAGE sloučí 2 položky (vč. NEW_HUB) do jediné NEW_PAGE a přezkoumá BLOCKED_UNSAFE
    const singleResult = enforceSplitStrategy({
      items: [
        { ...baseItem, clientId: "i1", targetType: "NEW_HUB", title: "Hlavní", slug: "hlavni", contentMarkdown: "Úvod." },
        {
          ...baseItem,
          clientId: "i2",
          targetType: "NEW_PAGE",
          title: "Podsekce",
          slug: "podsekce",
          contentMarkdown: "Detail a [xss](javascript:alert(1)).",
        },
      ],
      request: {
        sourceText: "Úvod",
        defaultTopic: "",
        defaultParentPageId: null,
        splitStrategy: "SINGLE_PAGE",
        targetExistingPageIds: [],
        userInstructions: "",
        preserveSourceText: true,
      },
      context: fakeContext,
      targetPages: [],
    });
    expect(singleResult.items).toHaveLength(1);
    expect(singleResult.items[0]?.targetType).toBe("NEW_PAGE");
    expect(singleResult.strategyAppliedNote).toBeTruthy();
    expect(
      singleResult.items[0]?.detectedLinks.some((link) => link.kind === "BLOCKED_UNSAFE"),
    ).toBe(true);

    // 2. SUBPAGES_UNDER_PARENT odstraní NEW_HUB a přemapuje pod rodiče
    const subpagesResult = enforceSplitStrategy({
      items: [
        { ...baseItem, clientId: "h1", targetType: "NEW_HUB", title: "Hub", slug: "hub", contentMarkdown: "Hub" },
        { ...baseItem, clientId: "p1", targetType: "NEW_PAGE", title: "Karta 1", slug: "karta-1", contentMarkdown: "Text 1" },
      ],
      request: {
        sourceText: "Text 1",
        defaultTopic: "",
        defaultParentPageId: hubParent.id,
        splitStrategy: "SUBPAGES_UNDER_PARENT",
        targetExistingPageIds: [],
        userInstructions: "",
        preserveSourceText: true,
      },
      context: fakeContext,
      targetPages: [],
    });
    expect(subpagesResult.items).toHaveLength(1);
    expect(subpagesResult.items[0]?.targetType).toBe("NEW_SUBPAGE_OF_EXISTING");
    expect(subpagesResult.items[0]?.suggestedParentId).toBe(hubParent.id);

    // 3. SPLIT_INTO_EXISTING_PAGES nepustí NEW_PAGE, zachová pořadí 2 vybraných stránek a sloučí nadbytečný text s unmatchedWarning
    const existingResult = enforceSplitStrategy({
      items: [
        {
          ...baseItem,
          clientId: "m1",
          targetType: "EXISTING_PAGE",
          targetPageId: pageA.id,
          title: "Stravenky",
          slug: "stravenky",
          contentMarkdown: "Paušál 120 Kč.",
        },
        {
          ...baseItem,
          clientId: "m2",
          targetType: "NEW_PAGE",
          title: "Nechtěná nová stránka",
          slug: "nechtena",
          contentMarkdown: "Extra text [bad](javascript:alert(1)) a [doc](https://docs.google.com/document/d/1/edit).",
        },
      ],
      request: {
        sourceText: "Paušál 120 Kč. Extra text.",
        defaultTopic: "",
        defaultParentPageId: null,
        splitStrategy: "SPLIT_INTO_EXISTING_PAGES",
        targetExistingPageIds: [pageA.id, pageB.id],
        userInstructions: "",
        preserveSourceText: true,
      },
      context: fakeContext,
      targetPages: [
        { id: pageA.id, title: pageA.title, slug: pageA.slug, status: pageA.status, headings: [], excerpt: "" },
        { id: pageB.id, title: pageB.title, slug: pageB.slug, status: pageB.status, headings: [], excerpt: "" },
      ],
    });
    expect(existingResult.items).toHaveLength(2);
    expect(existingResult.items.map((item) => item.targetPageId)).toEqual([pageA.id, pageB.id]);
    expect(existingResult.items.every((item) => item.targetType === "EXISTING_PAGE")).toBe(true);
    expect(existingResult.items[1]?.unmatchedWarning).toBe(true);
    expect(existingResult.items[1]?.contentMarkdown).toContain("Extra text");
    expect(existingResult.strategyAppliedNote).toBeTruthy();
    expect(
      existingResult.items[1]?.detectedLinks.some((link) => link.kind === "BLOCKED_UNSAFE"),
    ).toBe(true);
    expect(
      existingResult.items[1]?.detectedLinks.some((link) => link.kind === "GOOGLE_DRIVE_DOC"),
    ).toBe(true);
  });

  it("SPLIT_INTO_EXISTING_PAGES v MOCK režimu, COPY_ONLY bez zápisu do DB a bezpečné APPEND_TO_EXISTING s potvrzením a AuditLogem", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const editor = await requireIdentity("t4@intraweb.local");
    createdAuditActorIds.push(admin.id, editor.id);
    process.env.GEMINI_MODE = "mock";
    process.env.GEMINI_API_KEY = "";

    const draftTarget = await prisma.page.create({
      data: {
        title: "QA Cíl Stravenky",
        slug: `qa-cil-stravenky-${Date.now()}`,
        body: [
          { type: "paragraph", content: [{ type: "text", text: "Původní blok konceptu", styles: {} }] },
        ],
        status: "DRAFT",
        authorId: admin.id,
      },
    });
    const publishedTarget = await prisma.page.create({
      data: {
        title: "QA Cíl MultiSport",
        slug: `qa-cil-multisport-${Date.now()}`,
        body: [
          { type: "paragraph", content: [{ type: "text", text: "Původní publikovaný blok", styles: {} }] },
        ],
        status: "PUBLISHED",
        publishedAt: new Date(),
        authorId: admin.id,
      },
    });
    const deletedTarget = await prisma.page.create({
      data: {
        title: "QA Smazaný cíl",
        slug: `qa-smazany-cil-${Date.now()}`,
        body: [],
        status: "DRAFT",
        deletedAt: new Date(),
        authorId: admin.id,
      },
    });
    createdPageIds.push(draftTarget.id, publishedTarget.id, deletedTarget.id);

    authState.user = admin;

    // 1. Prázdné targetExistingPageIds -> 422
    const emptyTargetsRes = await analyzeImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceText: "Text",
          splitStrategy: "SPLIT_INTO_EXISTING_PAGES",
          targetExistingPageIds: [],
        }),
      }),
    );
    expect(emptyTargetsRes.status).toBe(422);

    // 2. Smazaná cílová stránka (deletedAt != null) -> 422
    const deletedTargetRes = await analyzeImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceText: "Text",
          splitStrategy: "SPLIT_INTO_EXISTING_PAGES",
          targetExistingPageIds: [deletedTarget.id],
        }),
      }),
    );
    expect(deletedTargetRes.status).toBe(422);

    // 3. MOCK analýza rozdělí text přesně mezi 2 vybrané existující stránky
    const splitRes = await analyzeImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceText: [
            "## Stravenky a příspěvek na stravování",
            "Každý zaměstnanec dostává stravenkový paušál.",
            "## MultiSport karta pro sport",
            "Kartu MultiSport objednáte přes HR.",
          ].join("\n\n"),
          splitStrategy: "SPLIT_INTO_EXISTING_PAGES",
          targetExistingPageIds: [draftTarget.id, publishedTarget.id],
          userInstructions: "Rozděl přesně podle tématu.",
          preserveSourceText: true,
        }),
      }),
    );
    expect(splitRes.status).toBe(200);
    const splitData = (await splitRes.json()) as { data: AnalyzeImportResponse };
    expect(splitData.data.splitStrategy).toBe("SPLIT_INTO_EXISTING_PAGES");
    expect(splitData.data.items).toHaveLength(2);
    expect(splitData.data.items.map((item) => item.targetPageId)).toEqual([
      draftTarget.id,
      publishedTarget.id,
    ]);
    expect(splitData.data.items.every((item) => item.targetType === "EXISTING_PAGE")).toBe(true);

    // 4. COPY_ONLY nic neuloží do DB
    const copyRes = await commitImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              clientId: "copy-1",
              targetType: "EXISTING_PAGE",
              targetPageId: draftTarget.id,
              existingPageAction: "COPY_ONLY",
              title: draftTarget.title,
              contentMarkdown: "Nový text jen ke zkopírování.",
            },
          ],
        }),
      }),
    );
    expect(copyRes.status).toBe(201);
    const copyPayload = (await copyRes.json()) as { data: CommitImportResponse };
    expect(copyPayload.data.copyOnlyPages).toHaveLength(1);
    expect(copyPayload.data.appendedPages).toHaveLength(0);
    const draftAfterCopy = await prisma.page.findUnique({ where: { id: draftTarget.id } });
    expect(JSON.stringify(draftAfterCopy?.body)).not.toContain("Nový text jen ke zkopírování");

    // 5. APPEND_TO_EXISTING na PUBLISHED bez confirmAppendToPublished -> 422
    const unconfirmedRes = await commitImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              clientId: "append-pub-fail",
              targetType: "EXISTING_PAGE",
              targetPageId: publishedTarget.id,
              existingPageAction: "APPEND_TO_EXISTING",
              confirmAppendToPublished: false,
              title: publishedTarget.title,
              contentMarkdown: "Připojený text bez potvrzení.",
            },
          ],
        }),
      }),
    );
    expect(unconfirmedRes.status).toBe(422);

    // 6. EDITOR s pages.canEdit (bez pages.canPublish) nesmí připojit k PUBLISHED (403), ale smí k DRAFT (201)
    authState.user = {
      ...editor,
      editorPermissions: [
        {
          moduleKey: "pages",
          canView: true,
          canCreate: false,
          canEdit: true,
          canPublish: false,
          canDelete: false,
          canManage: false,
          canMarkMandatory: false,
          canViewReceipts: false,
        },
      ],
    };

    const editorPubDenied = await commitImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              clientId: "ed-pub",
              targetType: "EXISTING_PAGE",
              targetPageId: publishedTarget.id,
              existingPageAction: "APPEND_TO_EXISTING",
              confirmAppendToPublished: true,
              title: publishedTarget.title,
              contentMarkdown: "Text od editora bez publish práva.",
            },
          ],
        }),
      }),
    );
    expect(editorPubDenied.status).toBe(403);

    const editorDraftOk = await commitImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              clientId: "ed-draft",
              targetType: "EXISTING_PAGE",
              targetPageId: draftTarget.id,
              existingPageAction: "APPEND_TO_EXISTING",
              appendWithDivider: true,
              title: draftTarget.title,
              contentMarkdown: "Připojený obsah pro koncept.",
            },
          ],
        }),
      }),
    );
    expect(editorDraftOk.status).toBe(201);

    // 7. ADMIN s confirmAppendToPublished: true připojí k PUBLISHED bez přepsání původních bloků + zapíše AuditLog
    authState.user = admin;
    const adminPubOk = await commitImportRoute(
      new Request("http://localhost:3000/api/v1/admin/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              clientId: "admin-pub",
              targetType: "EXISTING_PAGE",
              targetPageId: publishedTarget.id,
              existingPageAction: "APPEND_TO_EXISTING",
              confirmAppendToPublished: true,
              appendWithDivider: true,
              title: publishedTarget.title,
              contentMarkdown:
                "Doplněné podmínky MultiSport a [odkaz](https://www.multisport.cz) + [xss](javascript:alert(1)).",
              linkDecisions: [
                { url: "https://www.multisport.cz", label: "odkaz", action: "keep" },
                { url: "javascript:alert(1)", label: "xss", action: "remove" },
              ],
            },
          ],
        }),
      }),
    );
    expect(adminPubOk.status).toBe(201);
    const adminPubData = (await adminPubOk.json()) as { data: CommitImportResponse };
    expect(adminPubData.data.appendedPages).toHaveLength(1);
    expect(adminPubData.data.appendedPages[0]?.existingBlockCount).toBe(1);
    expect(adminPubData.data.appendedPages[0]?.addedBlockCount).toBeGreaterThanOrEqual(2);

    const refreshedPublished = await prisma.page.findUnique({ where: { id: publishedTarget.id } });
    expect(refreshedPublished?.status).toBe("PUBLISHED");
    expect(refreshedPublished?.slug).toBe(publishedTarget.slug);
    expect(refreshedPublished?.title).toBe(publishedTarget.title);
    const serializedBody = JSON.stringify(refreshedPublished?.body);
    expect(serializedBody).toContain("Původní publikovaný blok");
    expect(serializedBody).toContain('"type":"divider"');
    expect(serializedBody).toContain("Doplněné podmínky MultiSport");
    expect(serializedBody).not.toContain("javascript:");

    const appendAudit = await prisma.auditLog.findFirst({
      where: {
        actorId: admin.id,
        action: "CONTENT_IMPORT_APPEND",
        entityType: "PAGE",
        entityId: publishedTarget.id,
      },
      orderBy: { createdAt: "desc" },
    });
    expect(appendAudit).not.toBeNull();
    expect(appendAudit?.payload).toMatchObject({
      existingBlockCount: 1,
      previousStatus: "PUBLISHED",
    });

    // 8. SINGLE_ARTICLE s vypnutým modulem news -> 404 MODULE_DISABLED
    await prisma.moduleConfig.update({ where: { moduleKey: "news" }, data: { enabled: false } });
    try {
      const singleArticleDisabled = await analyzeImportRoute(
        new Request("http://localhost:3000/api/v1/admin/import/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceText: "# Novinka",
            splitStrategy: "SINGLE_ARTICLE",
          }),
        }),
      );
      expect(singleArticleDisabled.status).toBe(404);
    } finally {
      await prisma.moduleConfig.update({ where: { moduleKey: "news" }, data: { enabled: true } });
    }
  });
});
