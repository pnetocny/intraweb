import "dotenv/config";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import {
  UNCATEGORIZED_CATEGORY_LABEL,
  UNCATEGORIZED_CATEGORY_VALUE,
} from "@/lib/content-query";
import { compareManagedItems, parseManageSort } from "@/lib/content-status";
import { MANAGE_SORT_OPTIONS, PAGE_MANAGE_SORT_OPTIONS } from "@/features/admin/manage-list";
import {
  DOCUMENT_LIST_SORT_OPTIONS,
  parseDocumentListProps,
  validateDocumentListProps,
} from "@/lib/document-list-block";
import {
  filterAndSortReaderDocuments,
  type FilterableReaderDocument,
} from "@/features/documents/document-library-query";
import { resolveDocumentListBlock } from "@/features/documents/document-service";
import { createCategory, deleteCategory } from "@/features/taxonomy/category-service";
import { POST as createArticleRoute } from "@/app/api/v1/articles/route";
import { PATCH as patchArticleRoute } from "@/app/api/v1/articles/[id]/route";
import { POST as bulkArticlesRoute } from "@/app/api/v1/articles/bulk/route";
import { POST as uploadDocumentRoute } from "@/app/api/v1/documents/route";
import { PATCH as patchDocumentRoute } from "@/app/api/v1/documents/[id]/route";
import { POST as bulkDocumentsRoute } from "@/app/api/v1/documents/bulk/route";
import { deleteStoredFile } from "@/lib/uploads";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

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

const createdArticleIds: string[] = [];
const createdDocumentIds: string[] = [];
const createdCategoryIds: string[] = [];

afterEach(() => {
  authState.user = null;
});

afterAll(async () => {
  if (createdDocumentIds.length > 0) {
    const docs = await prisma.document.findMany({
      where: { id: { in: createdDocumentIds } },
      select: { id: true, storagePath: true },
    });
    await prisma.documentChunk.deleteMany({ where: { documentId: { in: createdDocumentIds } } });
    await prisma.contentAudience.deleteMany({
      where: { entityType: "DOCUMENT", entityId: { in: createdDocumentIds } },
    });
    await prisma.document.deleteMany({ where: { id: { in: createdDocumentIds } } });
    for (const doc of docs) {
      await deleteStoredFile(doc.storagePath).catch(() => undefined);
    }
  }
  if (createdArticleIds.length > 0) {
    await prisma.documentChunk.deleteMany({ where: { articleId: { in: createdArticleIds } } });
    await prisma.contentAudience.deleteMany({
      where: { entityType: "ARTICLE", entityId: { in: createdArticleIds } },
    });
    await prisma.article.deleteMany({ where: { id: { in: createdArticleIds } } });
  }
  if (createdCategoryIds.length > 0) {
    await prisma.category.deleteMany({ where: { id: { in: createdCategoryIds } } });
  }
});

describe("Řazení podle názvu A–Z i Z–A napříč správou a bloky", () => {
  it("MANAGE_SORT_OPTIONS a PAGE_MANAGE_SORT_OPTIONS obsahují Název A–Z i Název Z–A a správně řadí", () => {
    expect(MANAGE_SORT_OPTIONS.some((o) => o.value === "nazev" && o.label === "Název A–Z")).toBe(true);
    expect(MANAGE_SORT_OPTIONS.some((o) => o.value === "nazev-desc" && o.label === "Název Z–A")).toBe(true);
    expect(PAGE_MANAGE_SORT_OPTIONS.some((o) => o.value === "nazev-desc")).toBe(true);
    expect(parseManageSort("nazev-desc")).toBe("nazev-desc");

    const now = new Date();
    const items = [
      { title: "Beta", updatedAt: now },
      { title: "Alfa", updatedAt: now },
      { title: "Žofie", updatedAt: now },
    ];
    expect([...items].sort((a, b) => compareManagedItems(a, b, "nazev")).map((i) => i.title)).toEqual([
      "Alfa",
      "Beta",
      "Žofie",
    ]);
    expect([...items].sort((a, b) => compareManagedItems(a, b, "nazev-desc")).map((i) => i.title)).toEqual([
      "Žofie",
      "Beta",
      "Alfa",
    ]);
  });

  it("DOCUMENT_LIST_SORT_OPTIONS obsahuje Podle názvu Z–A (title_desc) a přijme __none__ kategorii", () => {
    expect(DOCUMENT_LIST_SORT_OPTIONS.some((o) => o.value === "title_asc" && o.label === "Podle názvu A–Z")).toBe(true);
    expect(DOCUMENT_LIST_SORT_OPTIONS.some((o) => o.value === "title_desc" && o.label === "Podle názvu Z–A")).toBe(true);

    const validated = validateDocumentListProps({
      sortBy: "title_desc",
      categoryId: UNCATEGORIZED_CATEGORY_VALUE,
      limit: 10,
    });
    expect(validated.ok).toBe(true);
    const parsed = parseDocumentListProps({
      sortBy: "title_desc",
      categoryId: UNCATEGORIZED_CATEGORY_VALUE,
    });
    expect(parsed.sortBy).toBe("title_desc");
    expect(parsed.categoryId).toBe(UNCATEGORIZED_CATEGORY_VALUE);
  });

  it("filterAndSortReaderDocuments umí vyfiltrovat pouze dokumenty Bez kategorie (__none__)", () => {
    const now = new Date();
    const docs: FilterableReaderDocument[] = [
      {
        id: "1",
        title: "Bez kategorie dokument",
        description: null,
        fileName: "a.txt",
        mimeType: "text/plain",
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
        category: null,
        tags: [],
      },
      {
        id: "2",
        title: "Zařazený dokument",
        description: null,
        fileName: "b.txt",
        mimeType: "text/plain",
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
        category: { slug: "hr", name: "HR" },
        tags: [],
      },
    ];

    const onlyUncategorized = filterAndSortReaderDocuments(docs, {
      categorySlug: UNCATEGORIZED_CATEGORY_VALUE,
    });
    expect(onlyUncategorized.map((d) => d.id)).toEqual(["1"]);
  });
});

describe("Možnost Bez kategorie u článků, dokumentů, hromadných akcí, bloku a mazání kategorií", () => {
  it("umožní vytvořit článek a dokument bez kategorie, hromadně kategorii odebrat, filtrovat blokem a řadit Z–A", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    authState.user = admin;

    const activeCategory = await prisma.category.findFirstOrThrow({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
    });
    const suffix = Date.now().toString(36);

    // 1. Článek bez kategorie (POST + PATCH + bulk setCategory null)
    const createArtRes = await createArticleRoute(
      new Request("http://localhost:3001/api/v1/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Článek bez kategorie ${suffix}`,
          perex: "Test volitelné kategorie",
          categoryId: null,
          body: [],
          tags: [],
          groupIds: [],
        }),
      }),
    );
    expect(createArtRes.status).toBe(201);
    const createdArt = (await createArtRes.json()) as { data: { id: string; categoryId: string | null } };
    createdArticleIds.push(createdArt.data.id);
    expect(createdArt.data.categoryId).toBeNull();

    // Přiřadit kategorii přes PATCH a pak zase odebrat přes bulk setCategory: null
    const assignArtRes = await patchArticleRoute(
      new Request(`http://localhost:3001/api/v1/articles/${createdArt.data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId: activeCategory.id }),
      }),
      { params: Promise.resolve({ id: createdArt.data.id }) },
    );
    expect(assignArtRes.status).toBe(200);
    const assignedArt = (await assignArtRes.json()) as { data: { categoryId: string | null } };
    expect(assignedArt.data.categoryId).toBe(activeCategory.id);

    const bulkClearArtRes = await bulkArticlesRoute(
      new Request("http://localhost:3001/api/v1/articles/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: [createdArt.data.id],
          action: "setCategory",
          categoryId: null,
        }),
      }),
    );
    expect(bulkClearArtRes.status).toBe(200);
    const refreshedArt = await prisma.article.findUnique({ where: { id: createdArt.data.id } });
    expect(refreshedArt?.categoryId).toBeNull();

    // 2. Dva publikované dokumenty bez kategorie (upload s prázdným categoryId) + řazení Z–A v bloku Seznam dokumentů
    const uploadDoc = async (title: string) => {
      const form = new FormData();
      form.set("file", new File([`Obsah ${title}`], `${suffix}.txt`, { type: "text/plain" }));
      form.set("title", title);
      form.set("categoryId", "");
      form.set("publish", "true");
      const res = await uploadDocumentRoute(
        new Request("http://localhost:3001/api/v1/documents", {
          method: "POST",
          body: form,
        }),
      );
      expect(res.status).toBe(201);
      const body = (await res.json()) as { data: { id: string; categoryId: string | null } };
      createdDocumentIds.push(body.data.id);
      expect(body.data.categoryId).toBeNull();
      return body.data.id;
    };

    const docAId = await uploadDoc(`AAA-TestDoc-${suffix}`);
    const docZId = await uploadDoc(`ZZZ-TestDoc-${suffix}`);

    // Ověř blok Seznam dokumentů s categoryId="__none__" a sortBy="title_desc"
    const resolved = await resolveDocumentListBlock(
      admin,
      {
        categoryId: UNCATEGORIZED_CATEGORY_VALUE,
        sortBy: "title_desc",
        limit: 50,
      },
      { moduleEnabledOverride: true },
    );
    expect(resolved.categoryName).toBe(UNCATEGORIZED_CATEGORY_LABEL);
    const matchedIds = resolved.items
      .filter((item) => item.id === docAId || item.id === docZId)
      .map((item) => item.id);
    expect(matchedIds).toEqual([docZId, docAId]);

    // PATCH dokumentu na kategorii a pak bulk odebrání přes __none__
    const patchDocRes = await patchDocumentRoute(
      new Request(`http://localhost:3001/api/v1/documents/${docAId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId: activeCategory.id }),
      }),
      { params: Promise.resolve({ id: docAId }) },
    );
    expect(patchDocRes.status).toBe(200);

    const bulkClearDocRes = await bulkDocumentsRoute(
      new Request("http://localhost:3001/api/v1/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: [docAId, docZId],
          action: "setCategory",
          categoryId: UNCATEGORIZED_CATEGORY_VALUE,
        }),
      }),
    );
    expect(bulkClearDocRes.status).toBe(200);
    const bulkClearDocJson = (await bulkClearDocRes.json()) as {
      data: { updated: number; skipped: number; errors: Array<{ id: string; issue: string }> };
    };
    expect(bulkClearDocJson.data.updated).toBe(1);
    expect(bulkClearDocJson.data.skipped).toBe(1);
    expect(bulkClearDocJson.data.errors).toEqual([{ id: docZId, issue: "already_in_category" }]);

    // 3. Smazání dočasné kategorie s přesunem obsahu do Bez kategorie (__none__)
    const tempCat = await createCategory({ user: admin, name: `Dočasná kat ${suffix}` });
    expect(tempCat.ok).toBe(true);
    if (!tempCat.ok) {
      return;
    }
    createdCategoryIds.push(tempCat.category.id);

    await prisma.article.update({
      where: { id: createdArt.data.id },
      data: { categoryId: tempCat.category.id },
    });

    const delRes = await deleteCategory({
      user: admin,
      id: tempCat.category.id,
      moveToCategoryId: UNCATEGORIZED_CATEGORY_VALUE,
    });
    expect(delRes.ok).toBe(true);
    const afterDeleteArticle = await prisma.article.findUnique({ where: { id: createdArt.data.id } });
    expect(afterDeleteArticle?.categoryId).toBeNull();
  });
});
