import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { buildStorageFileName, deleteStoredFile, saveUploadBytes, sha256Hex } from "@/lib/uploads";
import { POST as documentsBulkRoute } from "@/app/api/v1/documents/bulk/route";
import { POST as articlesBulkRoute } from "@/app/api/v1/articles/bulk/route";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const TEST_PREFIX = "bulk-category-test-";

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
    groups: user.groups.map((membership) => ({
      category: membership.group.category,
      code: membership.group.code,
      isActive: membership.group.isActive,
    })),
    editorPermissions: user.editorPermissions,
  };
}

async function cleanupFixtures() {
  const docs = await prisma.document.findMany({
    where: { title: { startsWith: TEST_PREFIX } },
    select: { id: true, storagePath: true },
  });
  const docIds = docs.map((doc) => doc.id);
  if (docIds.length > 0) {
    await prisma.documentChunk.deleteMany({ where: { documentId: { in: docIds } } });
    await prisma.documentTag.deleteMany({ where: { documentId: { in: docIds } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "DOCUMENT", entityId: { in: docIds } } });
    await prisma.document.deleteMany({ where: { id: { in: docIds } } });
    for (const doc of docs) {
      await deleteStoredFile(doc.storagePath);
    }
  }

  const articles = await prisma.article.findMany({
    where: { title: { startsWith: TEST_PREFIX } },
    select: { id: true },
  });
  const articleIds = articles.map((article) => article.id);
  if (articleIds.length > 0) {
    await prisma.documentChunk.deleteMany({ where: { articleId: { in: articleIds } } });
    await prisma.articleTag.deleteMany({ where: { articleId: { in: articleIds } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "ARTICLE", entityId: { in: articleIds } } });
    await prisma.article.deleteMany({ where: { id: { in: articleIds } } });
  }

  const polls = await prisma.poll.findMany({
    where: { title: { startsWith: TEST_PREFIX } },
    select: { id: true },
  });
  const pollIds = polls.map((poll) => poll.id);
  if (pollIds.length > 0) {
    await prisma.contentAudience.deleteMany({ where: { entityType: "POLL", entityId: { in: pollIds } } });
    await prisma.poll.deleteMany({ where: { id: { in: pollIds } } });
  }

  await prisma.moduleConfig.update({ where: { moduleKey: "documents" }, data: { enabled: true } });
  await prisma.moduleConfig.update({ where: { moduleKey: "news" }, data: { enabled: true } });
}

afterEach(async () => {
  authState.user = null;
  await cleanupFixtures();
});

async function createTestDocument(uploadedById: string, categoryId: string, suffix: string) {
  const bytes = new TextEncoder().encode(`Testovací dokument ${suffix}\n`);
  const storagePath = buildStorageFileName(".txt");
  await saveUploadBytes(storagePath, bytes);
  return prisma.document.create({
    data: {
      title: `${TEST_PREFIX}${suffix}`,
      description: "Test",
      categoryId,
      fileName: `${suffix}.txt`,
      mimeType: "text/plain",
      byteSize: bytes.byteLength,
      storagePath,
      checksumSha256: sha256Hex(bytes),
      status: "PUBLISHED",
      publishedAt: new Date(),
      uploadedById,
    },
  });
}

describe("Hromadná změna kategorie (dokumenty, aktuality a ankety)", () => {
  it("POST /api/v1/documents/bulk hromadně zařadí dokumenty do kategorie, hlídá RBAC, validaci i vypnutý modul", async () => {
    process.env.GEMINI_MODE = "mock";
    const admin = await requireIdentity("t5@intraweb.local");
    const reader = await requireIdentity("t1@intraweb.local");
    const readOnlyEditor: CurrentUser = {
      ...(await requireIdentity("t4@intraweb.local")),
      role: "EDITOR",
      editorPermissions: [
        {
          moduleKey: "documents",
          canView: true,
          canCreate: false,
          canEdit: false,
          canPublish: false,
          canDelete: false,
          canManage: false,
        },
      ],
    };

    const categories = await prisma.category.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      take: 2,
    });
    if (categories.length < 2) {
      throw new Error("Potřebujeme alespoň 2 aktivní kategorie.");
    }
    const catA = categories[0]!;
    const catB = categories[1]!;

    const doc1 = await createTestDocument(admin.id, catA.id, "doc-1");
    const doc2 = await createTestDocument(admin.id, catB.id, "doc-2");

    // Read-only editor a USER dostanou 403
    authState.user = readOnlyEditor;
    const editorRes = await documentsBulkRoute(
      new Request("http://localhost:3000/api/v1/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [doc1.id], action: "setCategory", categoryId: catB.id }),
      }),
    );
    expect(editorRes.status).toBe(403);

    authState.user = reader;
    const userRes = await documentsBulkRoute(
      new Request("http://localhost:3000/api/v1/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [doc1.id], action: "setCategory", categoryId: catB.id }),
      }),
    );
    expect(userRes.status).toBe(403);

    // Neplatné UUID vrátí 422
    authState.user = admin;
    const invalidRes = await documentsBulkRoute(
      new Request("http://localhost:3000/api/v1/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [doc1.id], action: "setCategory", categoryId: "neplatne-id" }),
      }),
    );
    expect(invalidRes.status).toBe(422);

    // Neexistující UUID kategorie nic nezmění
    const unknownCatRes = await documentsBulkRoute(
      new Request("http://localhost:3000/api/v1/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: [doc1.id],
          action: "setCategory",
          categoryId: "11111111-1111-4111-8111-111111111111",
        }),
      }),
    );
    expect(unknownCatRes.status).toBe(200);
    const unknownCatJson = (await unknownCatRes.json()) as {
      data?: { updated: number; skipped: number; errors: Array<{ issue: string }> };
    };
    expect(unknownCatJson.data?.updated).toBe(0);
    expect(unknownCatJson.data?.errors[0]?.issue).toBe("invalid_category");

    // ADMIN přeřadí doc1 do catB, doc2 (již v catB) přeskočí s already_in_category
    const okRes = await documentsBulkRoute(
      new Request("http://localhost:3000/api/v1/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [doc1.id, doc2.id], action: "setCategory", categoryId: catB.id }),
      }),
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as {
      data?: { updated: number; skipped: number; errors: Array<{ id: string; issue: string }> };
    };
    expect(okJson.data?.updated).toBe(1);
    expect(okJson.data?.skipped).toBe(1);
    expect(okJson.data?.errors).toEqual([{ id: doc2.id, issue: "already_in_category" }]);

    const updatedDoc1 = await prisma.document.findUniqueOrThrow({ where: { id: doc1.id } });
    expect(updatedDoc1.categoryId).toBe(catB.id);

    const audit = await prisma.auditLog.findFirst({
      where: { action: "DOCUMENT_CATEGORY_UPDATE", entityId: doc1.id },
    });
    expect(audit).not.toBeNull();

    // Vypnutý modul documents -> 404 MODULE_DISABLED
    await prisma.moduleConfig.update({ where: { moduleKey: "documents" }, data: { enabled: false } });
    try {
      const disabledRes = await documentsBulkRoute(
        new Request("http://localhost:3000/api/v1/documents/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: [doc1.id], action: "setCategory", categoryId: catA.id }),
        }),
      );
      expect(disabledRes.status).toBe(404);
    } finally {
      await prisma.moduleConfig.update({ where: { moduleKey: "documents" }, data: { enabled: true } });
    }
  });

  it("POST /api/v1/articles/bulk hromadně zařadí články i ankety do kategorie a hlídá oprávnění", async () => {
    process.env.GEMINI_MODE = "mock";
    const admin = await requireIdentity("t5@intraweb.local");
    const reader = await requireIdentity("t1@intraweb.local");

    const categories = await prisma.category.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      take: 2,
    });
    const catA = categories[0]!;
    const catB = categories[1]!;

    const article = await prisma.article.create({
      data: {
        title: `${TEST_PREFIX}Článek`,
        slug: `${TEST_PREFIX}clanek-${Date.now()}`,
        perex: "Perex",
        body: [{ type: "paragraph", content: [{ type: "text", text: "Text článku", styles: {} }] }],
        categoryId: catA.id,
        authorId: admin.id,
        status: "DRAFT",
      },
    });
    const poll = await prisma.poll.create({
      data: {
        title: `${TEST_PREFIX}Anketa`,
        categoryId: catA.id,
        authorId: admin.id,
        status: "DRAFT",
        options: {
          create: [
            { label: "Ano", sortOrder: 1 },
            { label: "Ne", sortOrder: 2 },
          ],
        },
      },
    });

    authState.user = reader;
    const forbiddenRes = await articlesBulkRoute(
      new Request("http://localhost:3000/api/v1/articles/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [article.id, poll.id], action: "setCategory", categoryId: catB.id }),
      }),
    );
    expect(forbiddenRes.status).toBe(403);

    authState.user = admin;
    const okRes = await articlesBulkRoute(
      new Request("http://localhost:3000/api/v1/articles/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [article.id, poll.id], action: "setCategory", categoryId: catB.id }),
      }),
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { data?: { updated: number; skipped: number } };
    expect(okJson.data?.updated).toBe(2);
    expect(okJson.data?.skipped).toBe(0);

    const updatedArticle = await prisma.article.findUniqueOrThrow({ where: { id: article.id } });
    const updatedPoll = await prisma.poll.findUniqueOrThrow({ where: { id: poll.id } });
    expect(updatedArticle.categoryId).toBe(catB.id);
    expect(updatedPoll.categoryId).toBe(catB.id);
  });
});
