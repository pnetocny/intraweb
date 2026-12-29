import "dotenv/config";
import { crc32 } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { listReaderArticles } from "@/features/news/article-service";
import { moveContentToTrash, permanentlyDeleteContent, restoreContentFromTrash } from "@/features/admin/trash-service";
import { runBulkContentAction } from "@/features/admin/bulk-content";
import { buildArticlesCsv, buildDocumentsCsv, canExportManagedContent } from "@/features/admin/content-csv";
import { importEditorFile, markdownToBlockNote } from "@/lib/blocknote-import";
import { reindexArticle } from "@/lib/rag/index-item";
import { deleteOrphanTagsBySlugs, upsertTagsByNames } from "@/lib/tag-store";
import { POST as trashRoute } from "@/app/api/v1/admin/trash/route";
import { GET as articlesExportRoute } from "@/app/api/v1/articles/export/route";
import { GET as documentsExportRoute } from "@/app/api/v1/documents/export/route";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const TEST_SLUG_PREFIX = "editorial-test-";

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

async function requireIdentity(email: string): Promise<CurrentUser> {
  const user = await loadIdentity(email);
  if (!user) {
    throw new Error(`Seed identita ${email} chybí. Spusťte prisma db seed.`);
  }
  return user;
}

async function cleanupEditorialFixtures(): Promise<void> {
  const articles = await prisma.article.findMany({
    where: { slug: { startsWith: TEST_SLUG_PREFIX } },
    select: { id: true },
  });
  const ids = articles.map((article) => article.id);
  if (ids.length > 0) {
    await prisma.documentChunk.deleteMany({ where: { articleId: { in: ids } } });
    await prisma.articleTag.deleteMany({ where: { articleId: { in: ids } } });
    await prisma.readReceipt.deleteMany({ where: { articleId: { in: ids } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "ARTICLE", entityId: { in: ids } } });
    await prisma.article.deleteMany({ where: { id: { in: ids } } });
  }
  await deleteOrphanTagsBySlugs(["alfa", "beta", "jedna", "dva", "tri", "ctyri", "pet", "hromadny-stitetek"]);
}

async function createPublishedArticle(input: {
  authorId: string;
  title: string;
  slug: string;
  tags?: string[];
}): Promise<{ id: string }> {
  const category = await prisma.category.findFirst({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
  if (!category) {
    throw new Error("Chybí kategorie pro testovací článek.");
  }
  const article = await prisma.article.create({
    data: {
      title: input.title,
      slug: input.slug,
      perex: "Testovací perex redakčních nástrojů.",
      body: [{ type: "paragraph", content: [{ type: "text", text: "Obsah pro RAG indexaci koše.", styles: {} }] }],
      status: "PUBLISHED",
      publishedAt: new Date(),
      categoryId: category.id,
      authorId: input.authorId,
    },
  });
  if (input.tags && input.tags.length > 0) {
    const upserted = await upsertTagsByNames(input.tags);
    if (!upserted.ok) {
      throw new Error("Nepodařilo se založit testovací štítky.");
    }
    await prisma.articleTag.createMany({
      data: upserted.tagIds.map((tagId) => ({ articleId: article.id, tagId })),
    });
  }
  return article;
}

function collectHrefs(value: unknown, hrefs: string[]): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectHrefs(item, hrefs);
    }
    return;
  }
  if (!value || typeof value !== "object") {
    return;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.href === "string") {
    hrefs.push(record.href);
  }
  for (const nested of Object.values(record)) {
    collectHrefs(nested, hrefs);
  }
}

function zipStore(files: Array<{ name: string; content: string }>): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const data = Buffer.from(file.content, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc >>> 0, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const localFull = Buffer.concat([local, name, data]);
    locals.push(localFull);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc >>> 0, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, name]));
    offset += localFull.length;
  }
  const centralDir = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return new Uint8Array(Buffer.concat([...locals, centralDir, eocd]));
}

function buildDocxWithJavascriptLink(): Uint8Array {
  return zipStore([
    {
      name: "[Content_Types].xml",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        "</Types>",
    },
    {
      name: "_rels/.rels",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        "</Relationships>",
    },
    {
      name: "word/_rels/document.xml.rels",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="javascript:alert(1)" TargetMode="External"/>' +
        "</Relationships>",
    },
    {
      name: "word/document.xml",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        "<w:body><w:p><w:hyperlink r:id=\"rId1\"><w:r><w:t>Nebezpecny odkaz</w:t></w:r></w:hyperlink></w:p></w:body>" +
        "</w:document>",
    },
  ]);
}

afterEach(async () => {
  authState.user = null;
  await cleanupEditorialFixtures();
});

describe("koš, obnova a RAG", () => {
  it("přesun do koše skryje článek, smaže RAG chunky a obnova publikovaný obsah znovu zaindexuje", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const reader = await requireIdentity("t1@intraweb.local");
    const article = await createPublishedArticle({
      authorId: admin.id,
      title: "Editorial koš RAG",
      slug: `${TEST_SLUG_PREFIX}kos-rag`,
    });
    await reindexArticle(article.id);
    expect(await prisma.documentChunk.count({ where: { articleId: article.id } })).toBeGreaterThan(0);
    expect((await listReaderArticles(reader)).some((item) => item.id === article.id)).toBe(true);

    const trashed = await moveContentToTrash({ user: admin, entityType: "ARTICLE", id: article.id });
    expect(trashed.ok).toBe(true);
    expect(await prisma.documentChunk.count({ where: { articleId: article.id } })).toBe(0);
    expect((await listReaderArticles(reader)).some((item) => item.id === article.id)).toBe(false);

    const restored = await restoreContentFromTrash({ user: admin, entityType: "ARTICLE", id: article.id });
    expect(restored.ok).toBe(true);
    const restoredRow = await prisma.article.findUnique({ where: { id: article.id } });
    expect(restoredRow?.deletedAt).toBeNull();
    expect(await prisma.documentChunk.count({ where: { articleId: article.id } })).toBeGreaterThan(0);
    expect((await listReaderArticles(reader)).some((item) => item.id === article.id)).toBe(true);
  });
});

describe("trvalé smazání jen pro ADMIN", () => {
  it("EDITOR i USER dostanou 403 na POST /api/v1/admin/trash purge", async () => {
    const editor = await requireIdentity("t4@intraweb.local");
    const user = await requireIdentity("t1@intraweb.local");
    const admin = await requireIdentity("t5@intraweb.local");
    const article = await createPublishedArticle({
      authorId: admin.id,
      title: "Editorial purge 403",
      slug: `${TEST_SLUG_PREFIX}purge-403`,
    });
    await moveContentToTrash({ user: admin, entityType: "ARTICLE", id: article.id });

    const editorDenied = await permanentlyDeleteContent({ user: editor, entityType: "ARTICLE", id: article.id });
    expect(editorDenied).toEqual({ ok: false, issue: "forbidden" });
    const userDenied = await permanentlyDeleteContent({ user, entityType: "ARTICLE", id: article.id });
    expect(userDenied).toEqual({ ok: false, issue: "forbidden" });

    authState.user = editor;
    const editorResponse = await trashRoute(
      new Request("http://localhost:3001/api/v1/admin/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "ARTICLE", id: article.id, action: "purge" }),
      }),
    );
    expect(editorResponse.status).toBe(403);

    authState.user = user;
    const userResponse = await trashRoute(
      new Request("http://localhost:3001/api/v1/admin/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "ARTICLE", id: article.id, action: "purge" }),
      }),
    );
    expect(userResponse.status).toBe(403);
    expect(await prisma.article.findUnique({ where: { id: article.id } })).not.toBeNull();
  });
});

describe("hromadné štítky s limitem 5", () => {
  it("přidá štítek jen tam, kde limit nepřekročí, a vrátí částečné přeskočení", async () => {
    const editor = await requireIdentity("t4@intraweb.local");
    const admin = await requireIdentity("t5@intraweb.local");
    const openArticle = await createPublishedArticle({
      authorId: admin.id,
      title: "Editorial tag open",
      slug: `${TEST_SLUG_PREFIX}tag-open`,
      tags: ["alfa", "beta"],
    });
    const fullArticle = await createPublishedArticle({
      authorId: admin.id,
      title: "Editorial tag full",
      slug: `${TEST_SLUG_PREFIX}tag-full`,
      tags: ["jedna", "dva", "tri", "ctyri", "pet"],
    });

    const result = await runBulkContentAction({
      user: editor,
      module: "articles",
      ids: [openArticle.id, fullArticle.id],
      action: "addTag",
      tag: "hromadny-stitetek",
    });

    expect(result.updated).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.errors).toEqual([{ id: fullArticle.id, issue: "max_tags" }]);
    expect(await prisma.articleTag.count({ where: { articleId: openArticle.id } })).toBe(3);
    expect(await prisma.articleTag.count({ where: { articleId: fullArticle.id } })).toBe(5);
  });
});

describe("CSV export aktualit a dokumentů", () => {
  it("použije BOM, středník, formula escaping a neobsahuje storagePath", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    await createPublishedArticle({
      authorId: admin.id,
      title: "=CMD",
      slug: `${TEST_SLUG_PREFIX}csv-formula`,
    });
    const articlesCsv = await buildArticlesCsv({ user: admin, query: "=CMD" });
    expect(articlesCsv.startsWith("\uFEFF")).toBe(true);
    expect(articlesCsv).toContain(";");
    expect(articlesCsv).toContain("'=CMD");
    expect(articlesCsv).not.toContain("storagePath");

    const documentsCsv = await buildDocumentsCsv({ user: admin });
    expect(documentsCsv.startsWith("\uFEFF")).toBe(true);
    expect(documentsCsv.split("\r\n")[0]).toContain(";");
    expect(documentsCsv).not.toContain("storagePath");
  });

  it("EDITOR bez canManage a USER export nedostanou", async () => {
    const editor = await requireIdentity("t4@intraweb.local");
    const user = await requireIdentity("t1@intraweb.local");
    expect(canExportManagedContent(editor, "news")).toBe(false);
    expect(canExportManagedContent(user, "news")).toBe(false);

    authState.user = editor;
    const editorArticles = await articlesExportRoute(new Request("http://localhost:3001/api/v1/articles/export"));
    expect(editorArticles.status).toBe(403);
    const editorDocuments = await documentsExportRoute(new Request("http://localhost:3001/api/v1/documents/export"));
    expect(editorDocuments.status).toBe(403);

    authState.user = user;
    const userArticles = await articlesExportRoute(new Request("http://localhost:3001/api/v1/articles/export"));
    expect(userArticles.status).toBe(403);
  });
});

describe("sanitizace importu editoru", () => {
  it("z Markdownu odstraní javascript: odkaz a ponechá text", async () => {
    const blocks = markdownToBlockNote("Text [klik](javascript:alert(1)) a [ok](https://monetplus.cz).");
    const hrefs: string[] = [];
    collectHrefs(blocks, hrefs);
    expect(hrefs.some((href) => href.toLowerCase().startsWith("javascript:"))).toBe(false);
    expect(hrefs).toContain("https://monetplus.cz");

    const imported = await importEditorFile({
      fileName: "poznamka.md",
      bytes: new TextEncoder().encode("# Nadpis\n\n[klik](javascript:alert(1))\n"),
    });
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      const importedHrefs: string[] = [];
      collectHrefs(imported.blocks, importedHrefs);
      expect(importedHrefs.some((href) => href.toLowerCase().startsWith("javascript:"))).toBe(false);
    }
  });

  it("z DOCX odstraní javascript: hypertextový odkaz", async () => {
    const imported = await importEditorFile({
      fileName: "import.docx",
      bytes: buildDocxWithJavascriptLink(),
    });
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      const hrefs: string[] = [];
      collectHrefs(imported.blocks, hrefs);
      expect(hrefs.some((href) => href.toLowerCase().startsWith("javascript:"))).toBe(false);
      const serialized = JSON.stringify(imported.blocks);
      expect(serialized.toLowerCase()).not.toContain("javascript:");
    }
  });
});
