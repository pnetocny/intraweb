import "dotenv/config";
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { canAccessContent } from "@/lib/permissions";
import { GROUP_CATALOG, summarizeAudienceSelection } from "@/lib/group-catalog";
import { canManageGlobalTags, canMergeGlobalTags } from "@/lib/tags";
import {
  createGlobalTag,
  deleteGlobalTag,
  mergeTags,
  renameGlobalTag,
} from "@/lib/tag-store";
import { listReaderArticles } from "@/features/news/article-service";
import { listReaderDocuments } from "@/features/documents/document-service";
import { searchRagChunks } from "@/lib/rag/search";
import { searchPortal } from "@/lib/search";
import { MODULE_KEYS } from "@/lib/module-keys";
import { JOB_DESCRIPTION_AUDIENCE, TEST_CONTENT, TEST_USERS } from "@/lib/test-fixtures";
import type { CurrentUser } from "@/lib/current-user";
import { GET as downloadMediaRoute } from "@/app/api/v1/media/[id]/route";
import { POST as createTagRoute } from "@/app/api/v1/tags/route";
import { DELETE as deleteTagRoute } from "@/app/api/v1/tags/[id]/route";

async function retryUntil<T>(load: () => Promise<T>, ok: (value: T) => boolean): Promise<T> {
  let last = await load();
  for (let attempt = 0; attempt < 20 && !ok(last); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    last = await load();
  }
  return last;
}

async function loadIdentity(email: string): Promise<CurrentUser | null> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    return null;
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

describe("nové 3sloupcové kódy skupin", () => {
  it("katalog obsahuje EPA/DID/GS, 9 lokací a 3 role", () => {
    expect(GROUP_CATALOG.filter((item) => item.category === "division").map((item) => item.code)).toEqual([
      "EPA",
      "DID",
      "GS",
    ]);
    expect(GROUP_CATALOG.filter((item) => item.category === "location")).toHaveLength(9);
    expect(GROUP_CATALOG.filter((item) => item.category === "position").map((item) => item.code)).toEqual([
      "TOP_MANAGEMENT",
      "TEAM_LEADER",
      "EMPLOYEE",
    ]);
  });

  it("shrnutí cílení skládá české věty", () => {
    expect(
      summarizeAudienceSelection([
        { category: "position", name: "TL" },
        { category: "division", name: "DID" },
        { category: "location", name: "Zlín, Za Dvorem" },
        { category: "location", name: "Brno, FIMU" },
      ]),
    ).toBe("Uvidí: TL z divize DID v lokacích Zlín, Za Dvorem nebo Brno, FIMU");
  });

  it("C4: T1 ALLOW, T3 DENY s novými lokacemi", () => {
    expect(
      canAccessContent({
        user: TEST_USERS.T1,
        targetGroups: TEST_CONTENT.C4,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("ALLOW");
    expect(
      canAccessContent({
        user: TEST_USERS.T3,
        targetGroups: TEST_CONTENT.C4,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }),
    ).toBe("DENY");
  });

  it("pracovní náplň pro TL a TopManagement: T1 ALLOW, T3 DENY", () => {
    expect(
      canAccessContent({
        user: TEST_USERS.T1,
        targetGroups: JOB_DESCRIPTION_AUDIENCE,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "documents",
      }),
    ).toBe("ALLOW");
    expect(
      canAccessContent({
        user: TEST_USERS.T3,
        targetGroups: JOB_DESCRIPTION_AUDIENCE,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "documents",
      }),
    ).toBe("DENY");
  });
});

describe("globální štítky jen ADMIN", () => {
  it("EDITOR nesmí spravovat, slučovat ani mazat globální štítky", () => {
    expect(canManageGlobalTags("ADMIN")).toBe(true);
    expect(canManageGlobalTags("EDITOR")).toBe(false);
    expect(canMergeGlobalTags("EDITOR")).toBe(false);
  });

  it("bez session vrátí POST a DELETE štítků 401", async () => {
    const created = await createTagRoute(
      new Request("http://localhost:3000/api/v1/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Test" }),
      }),
    );
    expect(created.status).toBe(401);
    const deleted = await deleteTagRoute(new Request("http://localhost:3000/api/v1/tags/11111111-1111-4111-8111-111111111111", { method: "DELETE" }), {
      params: Promise.resolve({ id: "11111111-1111-4111-8111-111111111111" }),
    });
    expect(deleted.status).toBe(401);
  });

  it("vytvoří, přejmenuje, sloučí a smaže štítek bez smazání obsahu", async () => {
    const admin = await prisma.user.findUnique({ where: { email: "t5@intraweb.local" } });
    const article = await prisma.article.findUnique({ where: { slug: "c0-bez-cileni" } });
    if (!admin || !article) {
      throw new Error("Chybí seed identity T5 nebo článek C0.");
    }

    const created = await createGlobalTag({ name: "Dočasný štítek QA", actorId: admin.id });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const duplicate = await createGlobalTag({ name: "Docasny stitek QA", actorId: admin.id });
    expect(duplicate).toEqual({ ok: false, issue: "duplicate_slug" });

    const renamed = await renameGlobalTag({
      tagId: created.tag.id,
      name: "Dočasný štítek QA 2",
      actorId: admin.id,
    });
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) {
      return;
    }
    expect(renamed.tag.slug).toBe("docasny-stitek-qa-2");

    await prisma.articleTag.upsert({
      where: { articleId_tagId: { articleId: article.id, tagId: renamed.tag.id } },
      update: {},
      create: { articleId: article.id, tagId: renamed.tag.id },
    });

    const target = await createGlobalTag({ name: "Cílový štítek QA", actorId: admin.id });
    expect(target.ok).toBe(true);
    if (!target.ok) {
      return;
    }
    const merged = await mergeTags({
      sourceTagId: renamed.tag.id,
      targetTagId: target.tag.id,
      actorId: admin.id,
    });
    expect(merged.ok).toBe(true);
    const moved = await prisma.articleTag.findUnique({
      where: { articleId_tagId: { articleId: article.id, tagId: target.tag.id } },
    });
    expect(moved).not.toBeNull();
    const audit = await prisma.auditLog.findFirst({
      where: { action: "TAG_MERGE", entityId: target.tag.id },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).not.toBeNull();

    const deleted = await deleteGlobalTag({ tagId: target.tag.id, actorId: admin.id });
    expect(deleted.ok).toBe(true);
    const stillThere = await prisma.article.findUnique({ where: { id: article.id } });
    expect(stillThere?.deletedAt).toBeNull();
    const leftover = await prisma.articleTag.findFirst({
      where: { articleId: article.id, tagId: target.tag.id },
    });
    expect(leftover).toBeNull();
    const deleteAudit = await prisma.auditLog.findFirst({
      where: { action: "TAG_DELETE", entityId: target.tag.id },
    });
    expect(deleteAudit).not.toBeNull();
  });
});

describe("filtrování obsahu a RAG podle štítků", () => {
  it("T1 vyfiltruje aktuality a dokumenty podle štítku a T3 neuvidí C4", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    if (!t1 || !t3) {
      throw new Error("Chybí seed identity.");
    }
    const news = await retryUntil(
      () => listReaderArticles(t1, { tagSlugs: ["novacci"] }),
      (rows) => rows.some((article) => article.slug === "predstaveni-novych-kolegu"),
    );
    expect(news.some((article) => article.slug === "predstaveni-novych-kolegu")).toBe(true);
    expect(news.every((article) => article.tags.some((row) => row.tag.slug === "novacci"))).toBe(true);

    const docs = await retryUntil(
      () => listReaderDocuments(t1, { tagSlugs: ["logomanual"] }),
      (rows) => rows.some((document) => document.title.includes("Logomanuál")),
    );
    expect(docs.some((document) => document.title.includes("Logomanuál"))).toBe(true);

    const t1C4 = await listReaderArticles(t1);
    const t3C4 = await listReaderArticles(t3);
    expect(t1C4.some((article) => article.slug === "c4-did-zlin")).toBe(true);
    expect(t3C4.some((article) => article.slug === "c4-did-zlin")).toBe(false);
  });

  it("RAG najde logomanuál podle štítku a T3 nedostane chunk C4", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    if (!t1 || !t3) {
      throw new Error("Chybí seed identity.");
    }
    const hits = await retryUntil(
      () => searchRagChunks({ user: t1, query: "logomanual", tagSlugs: ["logomanual"] }),
      (rows) => rows.some((hit) => hit.title.includes("Logomanuál")),
    );
    expect(hits.some((hit) => hit.title.includes("Logomanuál"))).toBe(true);

    const t1C4 = await retryUntil(
      () => searchRagChunks({ user: t1, query: "C4" }),
      (rows) => rows.some((hit) => hit.title.includes("C4")),
    );
    const t3C4 = await searchRagChunks({ user: t3, query: "C4" });
    expect(t1C4.some((hit) => hit.title.includes("C4"))).toBe(true);
    expect(t3C4.some((hit) => hit.title.includes("C4"))).toBe(false);
  });

  it("Ctrl+K najde štítek a odkáže na filtrovaný seznam", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    if (!t1) {
      throw new Error("Chybí T1.");
    }
    const hits = await searchPortal({ user: t1, query: "novacci", enabledModules: [...MODULE_KEYS] });
    expect(hits.some((hit) => hit.group === "Štítky" && hit.href.includes("/aktuality?tag=novacci"))).toBe(true);
  });

  it("RAG najde provozní řád Za Dvorem pro T1 a T3 ho nedostane", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    if (!t1 || !t3) {
      throw new Error("Chybí seed identity.");
    }
    const t1Hits = await retryUntil(
      () => searchRagChunks({ user: t1, query: "Jaký je provozní řád na Za Dvorem?" }),
      (rows) => rows.some((hit) => hit.title.includes("Provozní řád")),
    );
    const t3Hits = await searchRagChunks({ user: t3, query: "Jaký je provozní řád na Za Dvorem?" });
    expect(t1Hits.some((hit) => hit.title.includes("Provozní řád"))).toBe(true);
    expect(t3Hits.some((hit) => hit.title.includes("Provozní řád"))).toBe(false);
  });

  it("T1 stáhne dokument pracovní náplně, T3 dostane prázdný výsledek", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    if (!t1 || !t3) {
      throw new Error("Chybí seed identity.");
    }
    const docsT1 = await listReaderDocuments(t1);
    const docsT3 = await listReaderDocuments(t3);
    expect(docsT1.some((document) => document.title.includes("Pracovní náplň"))).toBe(true);
    expect(docsT3.some((document) => document.title.includes("Pracovní náplň"))).toBe(false);
  });
});

describe("hlavičky médií", () => {
  it("GET /api/v1/media/[id] bez session zůstává 401", async () => {
    const response = await downloadMediaRoute(
      new Request("http://localhost:3000/api/v1/media/22222222-2222-4222-8222-000000000005"),
      { params: Promise.resolve({ id: "22222222-2222-4222-8222-000000000005" }) },
    );
    expect(response.status).toBe(401);
  });
});
