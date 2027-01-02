import { prisma } from "@/lib/db";
import { UNCATEGORIZED_CATEGORY_VALUE } from "@/lib/content-query";
import { writeAuditLog } from "@/lib/audit";
import { slugifyTitle } from "@/lib/slug";
import { isUuid } from "@/lib/uuid";
import { isCategoryColorToken } from "@/lib/editor-modules";
import type { CurrentUser } from "@/lib/current-user";
import { canManageCategories } from "@/lib/permissions";
import { syncArticleIndexSafe, syncDocumentIndexSafe } from "@/lib/rag/lifecycle";

async function reindexPublishedCategoryContent(categoryId: string, actorId: string): Promise<void> {
  const [articles, documents] = await Promise.all([
    prisma.article.findMany({
      where: { categoryId, status: "PUBLISHED", deletedAt: null },
      select: { id: true },
    }),
    prisma.document.findMany({
      where: { categoryId, status: "PUBLISHED", deletedAt: null },
      select: { id: true },
    }),
  ]);
  for (const article of articles) {
    await syncArticleIndexSafe(article.id, actorId);
  }
  for (const document of documents) {
    await syncDocumentIndexSafe(document.id, actorId);
  }
}

export type ManagedCategoryRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  colorToken: string;
  sortOrder: number;
  isActive: boolean;
  articleCount: number;
  documentCount: number;
};

async function uniqueCategorySlug(base: string, excludeId?: string): Promise<string> {
  let slug = slugifyTitle(base);
  let suffix = 2;
  while (true) {
    const existing = await prisma.category.findUnique({ where: { slug } });
    if (!existing || existing.id === excludeId) {
      return slug;
    }
    slug = `${slugifyTitle(base)}-${suffix}`;
    suffix += 1;
  }
}

export async function listManagedCategories(): Promise<ManagedCategoryRow[]> {
  const rows = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      _count: {
        select: {
          articles: { where: { deletedAt: null } },
          documents: { where: { deletedAt: null } },
        },
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    colorToken: row.colorToken,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    articleCount: row._count.articles,
    documentCount: row._count.documents,
  }));
}

export async function createCategory(input: {
  user: CurrentUser;
  name: unknown;
  description?: unknown;
  colorToken?: unknown;
  sortOrder?: unknown;
}): Promise<{ ok: true; category: ManagedCategoryRow } | { ok: false; issue: string }> {
  if (!canManageCategories(input.user)) {
    return { ok: false, issue: "forbidden" };
  }
  if (typeof input.name !== "string" || !input.name.trim()) {
    return { ok: false, issue: "required_name" };
  }
  const name = input.name.trim().slice(0, 80);
  const description =
    typeof input.description === "string" && input.description.trim() ? input.description.trim().slice(0, 240) : null;
  const colorToken =
    typeof input.colorToken === "string" && isCategoryColorToken(input.colorToken) ? input.colorToken : "primary";
  const sortOrder = typeof input.sortOrder === "number" && Number.isFinite(input.sortOrder) ? Math.round(input.sortOrder) : 100;
  const slug = await uniqueCategorySlug(name);
  const created = await prisma.category.create({
    data: { name, slug, description, colorToken, sortOrder, isActive: true },
  });
  await writeAuditLog({
    actorId: input.user.id,
    action: "CATEGORY_CREATE",
    entityType: "Category",
    entityId: created.id,
    payload: { slug, name, colorToken, sortOrder },
  });
  const listed = await listManagedCategories();
  const category = listed.find((row) => row.id === created.id);
  if (!category) {
    return { ok: false, issue: "not_found" };
  }
  return { ok: true, category };
}

export async function updateCategory(input: {
  user: CurrentUser;
  id: string;
  name?: unknown;
  description?: unknown;
  colorToken?: unknown;
  sortOrder?: unknown;
  isActive?: unknown;
}): Promise<{ ok: true; category: ManagedCategoryRow } | { ok: false; issue: string }> {
  if (!canManageCategories(input.user)) {
    return { ok: false, issue: "forbidden" };
  }
  if (!isUuid(input.id)) {
    return { ok: false, issue: "not_found" };
  }
  const existing = await prisma.category.findUnique({ where: { id: input.id } });
  if (!existing) {
    return { ok: false, issue: "not_found" };
  }
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : existing.name;
  if (!name) {
    return { ok: false, issue: "required_name" };
  }
  const description =
    input.description === undefined
      ? existing.description
      : typeof input.description === "string" && input.description.trim()
        ? input.description.trim().slice(0, 240)
        : null;
  const colorToken =
    typeof input.colorToken === "string" && isCategoryColorToken(input.colorToken)
      ? input.colorToken
      : existing.colorToken;
  const sortOrder =
    typeof input.sortOrder === "number" && Number.isFinite(input.sortOrder)
      ? Math.round(input.sortOrder)
      : existing.sortOrder;
  const isActive = typeof input.isActive === "boolean" ? input.isActive : existing.isActive;
  const slug = name === existing.name ? existing.slug : await uniqueCategorySlug(name, existing.id);
  await prisma.category.update({
    where: { id: existing.id },
    data: { name, slug, description, colorToken, sortOrder, isActive },
  });
  if (name !== existing.name || slug !== existing.slug) {
    await reindexPublishedCategoryContent(existing.id, input.user.id);
  }
  await writeAuditLog({
    actorId: input.user.id,
    action: "CATEGORY_UPDATE",
    entityType: "Category",
    entityId: existing.id,
    payload: { slug, name, colorToken, sortOrder, isActive },
  });
  const listed = await listManagedCategories();
  const category = listed.find((row) => row.id === existing.id);
  if (!category) {
    return { ok: false, issue: "not_found" };
  }
  return { ok: true, category };
}

export async function deleteCategory(input: {
  user: CurrentUser;
  id: string;
  moveToCategoryId?: unknown;
}): Promise<{ ok: true } | { ok: false; issue: string }> {
  if (!canManageCategories(input.user)) {
    return { ok: false, issue: "forbidden" };
  }
  if (!isUuid(input.id)) {
    return { ok: false, issue: "not_found" };
  }
  const existing = await prisma.category.findUnique({
    where: { id: input.id },
    include: {
      _count: { select: { articles: true, documents: true } },
    },
  });
  if (!existing) {
    return { ok: false, issue: "not_found" };
  }
  const linked = existing._count.articles + existing._count.documents;
  let moveToCategoryId: string | null = null;
  let unassignLinked = false;
  if (linked > 0) {
    if (input.moveToCategoryId === UNCATEGORIZED_CATEGORY_VALUE) {
      unassignLinked = true;
    } else {
      if (typeof input.moveToCategoryId !== "string" || !isUuid(input.moveToCategoryId)) {
        return { ok: false, issue: "move_required" };
      }
      if (input.moveToCategoryId === existing.id) {
        return { ok: false, issue: "move_same" };
      }
      const target = await prisma.category.findUnique({ where: { id: input.moveToCategoryId } });
      if (!target) {
        return { ok: false, issue: "move_missing" };
      }
      moveToCategoryId = target.id;
    }
  }

  const [affectedArticles, affectedDocuments] =
    moveToCategoryId || unassignLinked
      ? await Promise.all([
          prisma.article.findMany({
            where: { categoryId: existing.id, status: "PUBLISHED", deletedAt: null },
            select: { id: true },
          }),
          prisma.document.findMany({
            where: { categoryId: existing.id, status: "PUBLISHED", deletedAt: null },
            select: { id: true },
          }),
        ])
      : [[], []];

  await prisma.$transaction(async (tx) => {
    if (moveToCategoryId || unassignLinked) {
      await tx.article.updateMany({
        where: { categoryId: existing.id },
        data: { categoryId: moveToCategoryId },
      });
      await tx.document.updateMany({
        where: { categoryId: existing.id },
        data: { categoryId: moveToCategoryId },
      });
    }
    await tx.category.delete({ where: { id: existing.id } });
  });

  if (moveToCategoryId || unassignLinked) {
    for (const article of affectedArticles) {
      await syncArticleIndexSafe(article.id, input.user.id);
    }
    for (const document of affectedDocuments) {
      await syncDocumentIndexSafe(document.id, input.user.id);
    }
  }

  await writeAuditLog({
    actorId: input.user.id,
    action: "CATEGORY_DELETE",
    entityType: "Category",
    entityId: existing.id,
    payload: {
      slug: existing.slug,
      movedTo: moveToCategoryId,
      articleCount: existing._count.articles,
      documentCount: existing._count.documents,
    },
  });
  return { ok: true };
}
