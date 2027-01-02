import { UNCATEGORIZED_CATEGORY_LABEL, UNCATEGORIZED_CATEGORY_VALUE } from "@/lib/content-query";
import { prisma } from "@/lib/db";
import { loadAudienceMap, replaceAudience } from "@/lib/audience";
import { canPreviewContent, canReadPublishedContent, filterReaderContent } from "@/lib/content-access";
import { canAccessContent } from "@/lib/permissions";
import { isModuleEnabled } from "@/lib/modules";
import { replaceDocumentTags } from "@/lib/tag-store";
import { uniqueNormalizedTags } from "@/lib/tags";
import {
  buildStorageFileName,
  readStoredFile,
  saveUploadBytes,
  sha256Hex,
  validateUploadFile,
} from "@/lib/uploads";
import { syncDocumentIndexSafe } from "@/lib/rag/lifecycle";
import type { CurrentUser } from "@/lib/current-user";
import { isUuid } from "@/lib/uuid";
import { buildDocumentTagFilterWhere, documentTagListWhere } from "@/lib/tag-query";
import { lifecycleDatesForStatus } from "@/lib/content-lifecycle";
import {
  extractDocumentListBlocks,
  extractSimpleAndTagSlugs,
  matchesDocumentTagGroups,
  parseDocumentListProps,
  resolveEffectiveTagGroups,
  type DocumentListSortBy,
  type ResolvedDocumentList,
  type ResolvedDocumentListsMap,
} from "@/lib/document-list-block";

export { buildDocumentTagFilterWhere };

export async function listReaderDocuments(user: CurrentUser, options?: { tagSlugs?: string[] }) {
  const moduleEnabled = await isModuleEnabled("documents");
  if (!moduleEnabled) {
    return [];
  }
  const tagSlugs = options?.tagSlugs ?? [];
  const documents = await prisma.document.findMany({
    where: { deletedAt: null, status: "PUBLISHED", ...documentTagListWhere(tagSlugs) },
    orderBy: { createdAt: "desc" },
    include: {
      category: true,
      tags: { include: { tag: true } },
    },
  });
  const audiences = await loadAudienceMap(
    "DOCUMENT",
    documents.map((document) => document.id),
  );
  return filterReaderContent({
    user,
    items: documents,
    audiences,
    moduleEnabled: true,
    moduleKey: "documents",
  }).map(toPublicDocument);
}

function toPublicDocument<T extends { storagePath: string }>(document: T): Omit<T, "storagePath"> {
  const { storagePath: _storagePath, ...rest } = document;
  void _storagePath;
  return rest;
}

export async function listManagedDocuments(user: CurrentUser, options?: { trash?: boolean }) {
  const documents = await prisma.document.findMany({
    where: options?.trash ? { deletedAt: { not: null } } : { deletedAt: null },
    orderBy: { updatedAt: "desc" },
    include: {
      category: true,
      tags: { include: { tag: true } },
    },
  });
  const audiences = await loadAudienceMap(
    "DOCUMENT",
    documents.map((document) => document.id),
  );
  return documents
    .filter((document) =>
      canPreviewContent({
        user,
        targetGroups: audiences.get(document.id) ?? [],
        moduleEnabled: true,
        status: document.status,
        moduleKey: "documents",
      }),
    )
    .map(toPublicDocument);
}

export async function getManagedDocument(user: CurrentUser, id: string) {
  if (!isUuid(id)) {
    return null;
  }
  const document = await prisma.document.findFirst({
    where: { id, deletedAt: null },
    include: {
      category: true,
      tags: { include: { tag: true } },
    },
  });
  if (!document) {
    return null;
  }
  const audiences = await loadAudienceMap("DOCUMENT", [document.id]);
  if (
    !canPreviewContent({
      user,
      targetGroups: audiences.get(document.id) ?? [],
      moduleEnabled: true,
      status: document.status,
      moduleKey: "documents",
    })
  ) {
    return null;
  }
  const groupIds = (
    await prisma.contentAudience.findMany({
      where: { entityType: "DOCUMENT", entityId: document.id },
      select: { groupId: true },
    })
  ).map((row) => row.groupId);
  return { ...toPublicDocument(document), groupIds };
}

function compareDocumentsBySort(
  sortBy: DocumentListSortBy,
  left: { id: string; title: string; publishedAt: Date | null; createdAt: Date; updatedAt: Date },
  right: { id: string; title: string; publishedAt: Date | null; createdAt: Date; updatedAt: Date },
): number {
  if (sortBy === "published_desc") {
    const leftPublished = (left.publishedAt ?? left.createdAt).getTime();
    const rightPublished = (right.publishedAt ?? right.createdAt).getTime();
    if (rightPublished !== leftPublished) {
      return rightPublished - leftPublished;
    }
    const updatedDiff = right.updatedAt.getTime() - left.updatedAt.getTime();
    if (updatedDiff !== 0) {
      return updatedDiff;
    }
    return left.id.localeCompare(right.id);
  }
  if (sortBy === "updated_desc") {
    const updatedDiff = right.updatedAt.getTime() - left.updatedAt.getTime();
    if (updatedDiff !== 0) {
      return updatedDiff;
    }
    const titleDiff = left.title.localeCompare(right.title, "cs", { sensitivity: "base" });
    if (titleDiff !== 0) {
      return titleDiff;
    }
    return left.id.localeCompare(right.id);
  }
  if (sortBy === "title_desc") {
    const titleDiff = right.title.localeCompare(left.title, "cs", { sensitivity: "base" });
    if (titleDiff !== 0) {
      return titleDiff;
    }
    return left.id.localeCompare(right.id);
  }
  const titleDiff = left.title.localeCompare(right.title, "cs", { sensitivity: "base" });
  if (titleDiff !== 0) {
    return titleDiff;
  }
  return left.id.localeCompare(right.id);
}

export async function resolveDocumentListBlock(
  user: CurrentUser,
  rawProps: unknown,
  options?: { moduleEnabledOverride?: boolean },
): Promise<ResolvedDocumentList & { totalMatches: number }> {
  const props = parseDocumentListProps(rawProps);
  const tagGroups = resolveEffectiveTagGroups(props);
  const simpleTagSlugs = extractSimpleAndTagSlugs(tagGroups);
  const hasTagFilter = tagGroups.length > 0;
  const moduleEnabled =
    options?.moduleEnabledOverride !== undefined
      ? options.moduleEnabledOverride
      : await isModuleEnabled("documents");

  if (!moduleEnabled) {
    return {
      moduleEnabled: false,
      items: [],
      categorySlug: null,
      categoryName: null,
      tagSlugs: [],
      hasTagFilter: false,
      totalMatches: 0,
    };
  }

  const isUncategorizedFilter = props.categoryId === UNCATEGORIZED_CATEGORY_VALUE;
  const tagFilterWhere = buildDocumentTagFilterWhere(tagGroups);
  const [category, documents] = await Promise.all([
    props.categoryId && !isUncategorizedFilter
      ? prisma.category.findFirst({
          where: { id: props.categoryId },
          select: { id: true, slug: true, name: true },
        })
      : Promise.resolve(null),
    prisma.document.findMany({
      where: {
        deletedAt: null,
        status: props.showArchived ? { in: ["PUBLISHED", "ARCHIVED"] } : "PUBLISHED",
        ...(isUncategorizedFilter
          ? { categoryId: null }
          : props.categoryId
            ? { categoryId: props.categoryId }
            : {}),
        ...tagFilterWhere,
      },
      include: {
        category: { select: { id: true, slug: true, name: true } },
        tags: { include: { tag: { select: { id: true, slug: true, name: true } } } },
      },
    }),
  ]);

  const audiences = await loadAudienceMap(
    "DOCUMENT",
    documents.map((document) => document.id),
  );

  const allowed = documents
    .filter((document) => {
      if (document.status === "DRAFT") {
        return false;
      }
      if (document.status === "ARCHIVED" && !props.showArchived) {
        return false;
      }
      return (
        canAccessContent({
          user,
          targetGroups: audiences.get(document.id) ?? [],
          moduleEnabled: true,
          status: document.status,
          view: "reader",
          moduleKey: "documents",
          allowArchived: props.showArchived,
        }) === "ALLOW"
      );
    })
    .sort((left, right) => compareDocumentsBySort(props.sortBy, left, right));

  const limited = allowed.slice(0, props.limit);

  return {
    moduleEnabled: true,
    totalMatches: allowed.length,
    categorySlug: isUncategorizedFilter ? UNCATEGORIZED_CATEGORY_VALUE : (category?.slug ?? null),
    categoryName: isUncategorizedFilter ? UNCATEGORIZED_CATEGORY_LABEL : (category?.name ?? null),
    tagSlugs: simpleTagSlugs,
    hasTagFilter,
    items: limited.map((document) => ({
      id: document.id,
      title: document.title,
      description: document.description,
      fileName: document.fileName,
      mimeType: document.mimeType,
      byteSize: document.byteSize,
      status: document.status === "ARCHIVED" ? "ARCHIVED" : "PUBLISHED",
      updatedAt: document.updatedAt.toISOString(),
      publishedAt: document.publishedAt ? document.publishedAt.toISOString() : null,
      categoryName: document.category?.name ?? UNCATEGORIZED_CATEGORY_LABEL,
      categorySlug: document.category?.slug ?? "",
      tags: document.tags.map((row) => ({
        id: row.tag.id,
        slug: row.tag.slug,
        name: row.tag.name,
      })),
    })),
  };
}

export async function resolveDocumentListsForBody(
  user: CurrentUser,
  body: unknown,
): Promise<ResolvedDocumentListsMap> {
  const blocks = extractDocumentListBlocks(body);
  if (blocks.length === 0) {
    return {};
  }
  const moduleEnabled = await isModuleEnabled("documents");
  if (!moduleEnabled) {
    const disabledMap: ResolvedDocumentListsMap = {};
    for (const block of blocks) {
      disabledMap[block.key] = {
        moduleEnabled: false,
        items: [],
        categorySlug: null,
        categoryName: null,
        tagSlugs: [],
        hasTagFilter: false,
      };
    }
    return disabledMap;
  }

  const resolvedEntries = await Promise.all(
    blocks.map(async (block) => {
      const resolved = await resolveDocumentListBlock(user, block.props, {
        moduleEnabledOverride: true,
      });
      const { totalMatches: _totalMatches, ...publicList } = resolved;
      void _totalMatches;
      return [block.key, publicList] as const;
    }),
  );

  return Object.fromEntries(resolvedEntries);
}

async function isArchivedDocumentExposedInDocumentList(input: {
  user: CurrentUser;
  categoryId: string | null;
  tagSlugs: Set<string>;
}): Promise<boolean> {
  const matchesBlock = (body: unknown): boolean => {
    const blocks = extractDocumentListBlocks(body);
    return blocks.some((entry) => {
      if (!entry.props.showArchived) {
        return false;
      }
      if (entry.props.categoryId === UNCATEGORIZED_CATEGORY_VALUE) {
        if (input.categoryId !== null) {
          return false;
        }
      } else if (entry.props.categoryId && entry.props.categoryId !== input.categoryId) {
        return false;
      }
      const tagGroups = resolveEffectiveTagGroups(entry.props);
      if (!matchesDocumentTagGroups(input.tagSlugs, tagGroups)) {
        return false;
      }
      return true;
    });
  };

  const pages = await prisma.page.findMany({
    where: { deletedAt: null, status: "PUBLISHED" },
    select: { id: true, status: true, body: true },
  });
  const matchingPages = pages.filter((page) => matchesBlock(page.body));
  if (matchingPages.length > 0) {
    const pageAudiences = await loadAudienceMap(
      "PAGE",
      matchingPages.map((page) => page.id),
    );
    const accessiblePages = filterReaderContent({
      user: input.user,
      items: matchingPages,
      audiences: pageAudiences,
      moduleEnabled: true,
      moduleKey: "dashboard",
    });
    if (accessiblePages.length > 0) {
      return true;
    }
  }

  const newsEnabled = await isModuleEnabled("news");
  if (!newsEnabled) {
    return false;
  }
  const articles = await prisma.article.findMany({
    where: { deletedAt: null, status: "PUBLISHED" },
    select: { id: true, status: true, body: true },
  });
  const matchingArticles = articles.filter((article) => matchesBlock(article.body));
  if (matchingArticles.length > 0) {
    const articleAudiences = await loadAudienceMap(
      "ARTICLE",
      matchingArticles.map((article) => article.id),
    );
    const accessibleArticles = filterReaderContent({
      user: input.user,
      items: matchingArticles,
      audiences: articleAudiences,
      moduleEnabled: true,
      moduleKey: "news",
    });
    if (accessibleArticles.length > 0) {
      return true;
    }
  }

  return false;
}

export async function getDocumentForDownload(input: {
  user: CurrentUser;
  id: string;
  view: "reader" | "adminPreview";
}) {
  if (!isUuid(input.id)) {
    return null;
  }
  const moduleEnabled = await isModuleEnabled("documents");
  if (!moduleEnabled) {
    return null;
  }
  const document = await prisma.document.findFirst({
    where: { id: input.id, deletedAt: null },
    include: {
      tags: { include: { tag: { select: { slug: true } } } },
    },
  });
  if (!document) {
    return null;
  }
  const audiences = await loadAudienceMap("DOCUMENT", [document.id]);
  const targetGroups = audiences.get(document.id) ?? [];

  if (input.view === "adminPreview") {
    if (
      !canPreviewContent({
        user: input.user,
        targetGroups,
        moduleEnabled: true,
        status: document.status,
        moduleKey: "documents",
      })
    ) {
      return null;
    }
  } else if (document.status === "ARCHIVED") {
    const abacAllowed =
      canAccessContent({
        user: input.user,
        targetGroups,
        moduleEnabled: true,
        status: document.status,
        view: "reader",
        moduleKey: "documents",
        allowArchived: true,
      }) === "ALLOW";
    if (!abacAllowed) {
      return null;
    }
    const canSeeArchived =
      canPreviewContent({
        user: input.user,
        targetGroups,
        moduleEnabled: true,
        status: document.status,
        moduleKey: "documents",
      }) ||
      (await isArchivedDocumentExposedInDocumentList({
        user: input.user,
        categoryId: document.categoryId,
        tagSlugs: new Set(document.tags.map((row) => row.tag.slug)),
      }));
    if (!canSeeArchived) {
      return null;
    }
  } else if (
    !canReadPublishedContent({
      user: input.user,
      targetGroups,
      moduleEnabled: true,
      status: document.status,
      moduleKey: "documents",
    })
  ) {
    return null;
  }

  const bytes = await readStoredFile(document.storagePath);
  if (!bytes) {
    return null;
  }
  return { document, bytes };
}

export async function createDocumentFromUpload(input: {
  user: CurrentUser;
  title: string;
  description: string;
  categoryId?: string | null;
  tags: string[];
  groupIds: string[];
  isQuickLink: boolean;
  originalName: string;
  mimeType: string;
  bytes: Uint8Array;
  publish: boolean;
}) {
  const validation = validateUploadFile({
    originalName: input.originalName,
    mimeType: input.mimeType,
    bytes: input.bytes,
  });
  if (!validation.ok) {
    return { ok: false as const, errors: validation.errors };
  }

  let resolvedCategoryId: string | null = null;
  const rawCategoryId = typeof input.categoryId === "string" ? input.categoryId.trim() : "";
  if (rawCategoryId) {
    if (!isUuid(rawCategoryId)) {
      return { ok: false as const, errors: [{ field: "categoryId", issue: "invalid_category" }] };
    }
    const category = await prisma.category.findFirst({
      where: { id: rawCategoryId, isActive: true },
      select: { id: true },
    });
    if (!category) {
      return { ok: false as const, errors: [{ field: "categoryId", issue: "invalid_category" }] };
    }
    resolvedCategoryId = category.id;
  }

  const storagePath = buildStorageFileName(validation.extension);
  await saveUploadBytes(storagePath, input.bytes);

  const document = await prisma.document.create({
    data: {
      title: input.title.trim() || input.originalName,
      description: input.description.trim() || null,
      categoryId: resolvedCategoryId,
      fileName: input.originalName,
      mimeType: validation.mimeType,
      byteSize: input.bytes.byteLength,
      storagePath,
      checksumSha256: sha256Hex(input.bytes),
      status: input.publish ? "PUBLISHED" : "DRAFT",
      publishedAt: input.publish ? new Date() : null,
      isQuickLink: input.isQuickLink,
      uploadedById: input.user.id,
    },
  });

  const tags = await replaceDocumentTags(document.id, input.tags);
  if (!tags.ok) {
    await prisma.document.update({
      where: { id: document.id },
      data: { deletedAt: new Date() },
    });
    return { ok: false as const, errors: [{ field: "tags", issue: tags.issue }] };
  }
  await replaceAudience("DOCUMENT", document.id, input.groupIds);
  await syncDocumentIndexSafe(document.id, input.user.id);
  return { ok: true as const, document };
}

export async function updateDocument(input: {
  user: CurrentUser;
  id: string;
  title?: string;
  description?: string;
  categoryId?: string | null;
  tags?: string[];
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  groupIds?: string[];
}) {
  if (!isUuid(input.id)) {
    return { ok: false as const, issue: "not_found" };
  }
  const existing = await prisma.document.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    return { ok: false as const, issue: "not_found" };
  }
  const audiences = await loadAudienceMap("DOCUMENT", [existing.id]);
  if (
    !canPreviewContent({
      user: input.user,
      targetGroups: audiences.get(existing.id) ?? [],
      moduleEnabled: true,
      status: existing.status,
      moduleKey: "documents",
    })
  ) {
    return { ok: false as const, issue: "not_found" };
  }

  let nextCategoryId: string | null | undefined = undefined;
  if (input.categoryId !== undefined) {
    const trimmed = typeof input.categoryId === "string" ? input.categoryId.trim() : "";
    if (!trimmed) {
      nextCategoryId = null;
    } else {
      if (!isUuid(trimmed)) {
        return { ok: false as const, issue: "invalid_category" };
      }
      const category = await prisma.category.findFirst({
        where: { id: trimmed, isActive: true },
        select: { id: true },
      });
      if (!category) {
        return { ok: false as const, issue: "invalid_category" };
      }
      nextCategoryId = category.id;
    }
  }

  if (input.tags) {
    const unique = uniqueNormalizedTags(input.tags);
    if (!unique.ok) {
      return { ok: false as const, issue: unique.issue };
    }
  }

  const status = input.status ?? existing.status;
  const dates = lifecycleDatesForStatus({
    nextStatus: status,
    previousStatus: existing.status,
    publishedAt: existing.publishedAt,
    archivedAt: existing.archivedAt,
  });
  const document = await prisma.document.update({
    where: { id: existing.id },
    data: {
      title: input.title?.trim() || existing.title,
      description: input.description !== undefined ? input.description.trim() || null : existing.description,
      categoryId: nextCategoryId !== undefined ? nextCategoryId : existing.categoryId,
      status,
      publishedAt: dates.publishedAt,
      archivedAt: dates.archivedAt,
    },
  });
  if (input.tags) {
    const replaced = await replaceDocumentTags(document.id, input.tags);
    if (!replaced.ok) {
      return { ok: false as const, issue: replaced.issue };
    }
  }
  if (input.groupIds) {
    await replaceAudience("DOCUMENT", document.id, input.groupIds);
  }
  await syncDocumentIndexSafe(document.id, input.user.id);
  return { ok: true as const, document };
}

export async function softDeleteDocument(user: CurrentUser, id: string) {
  const { moveContentToTrash } = await import("@/features/admin/trash-service");
  const result = await moveContentToTrash({ user, entityType: "DOCUMENT", id });
  return result.ok;
}
