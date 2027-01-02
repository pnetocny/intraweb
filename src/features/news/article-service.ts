import { prisma } from "@/lib/db";
import { loadAudienceMap, replaceAudience } from "@/lib/audience";
import { parseBlockNoteBody, validateBlockNoteContent, EMPTY_BLOCKNOTE_BODY } from "@/lib/blocknote-content";
import { validateAndAttachBodyMedia, validateAndAttachMediaIds } from "@/features/media/media-service";
import { filterReaderContent, canPreviewContent, canReadPublishedContent } from "@/lib/content-access";
import { isModuleEnabled } from "@/lib/modules";
import { replaceArticleTags } from "@/lib/tag-store";
import { slugifyTitle } from "@/lib/slug";
import { nextArticleVersion } from "@/lib/read-receipts";
import { lifecycleDatesForStatus } from "@/lib/content-lifecycle";
import { writeAuditLog } from "@/lib/audit";
import { notifyMandatoryNewsSafe } from "@/lib/adapters/slack";
import { syncArticleIndexSafe } from "@/lib/rag/lifecycle";
import type { CurrentUser } from "@/lib/current-user";
import type { Prisma } from "@/generated/prisma/client";
import { isUuid } from "@/lib/uuid";
import { articleTagListWhere } from "@/lib/tag-query";

const articleListSelect = {
  id: true,
  title: true,
  slug: true,
  perex: true,
  status: true,
  isMandatory: true,
  version: true,
  publishedAt: true,
  updatedAt: true,
  coverPath: true,
  coverVideoMediaId: true,
  category: { select: { id: true, slug: true, name: true } },
  tags: { include: { tag: { select: { id: true, slug: true, name: true } } } },
} satisfies Prisma.ArticleSelect;

export async function loadVideoDurationMap(
  videoMediaIds: ReadonlyArray<string | null | undefined>,
): Promise<Map<string, number>> {
  const uniqueIds = [...new Set(videoMediaIds.filter((id): id is string => typeof id === "string" && isUuid(id)))];
  if (uniqueIds.length === 0) {
    return new Map();
  }
  const assets = await prisma.mediaAsset.findMany({
    where: { id: { in: uniqueIds }, kind: "VIDEO", deletedAt: null },
    select: { id: true, durationSeconds: true },
  });
  const map = new Map<string, number>();
  for (const asset of assets) {
    if (typeof asset.durationSeconds === "number" && Number.isFinite(asset.durationSeconds)) {
      map.set(asset.id, asset.durationSeconds);
    }
  }
  return map;
}

export async function listReaderArticles(
  user: CurrentUser,
  options?: { mandatoryOnly?: boolean; tagSlugs?: string[] },
) {
  const moduleEnabled = await isModuleEnabled("news");
  if (!moduleEnabled) {
    return [];
  }
  const tagSlugs = options?.tagSlugs ?? [];
  const articles = await prisma.article.findMany({
    where: {
      deletedAt: null,
      status: "PUBLISHED",
      ...(options?.mandatoryOnly ? { isMandatory: true } : {}),
      ...articleTagListWhere(tagSlugs),
    },
    orderBy: { publishedAt: "desc" },
    select: articleListSelect,
  });
  const audiences = await loadAudienceMap(
    "ARTICLE",
    articles.map((article) => article.id),
  );
  return filterReaderContent({
    user,
    items: articles,
    audiences,
    moduleEnabled: true,
    moduleKey: "news",
  });
}

export async function getReaderArticleBySlug(user: CurrentUser, slug: string) {
  const moduleEnabled = await isModuleEnabled("news");
  if (!moduleEnabled) {
    return null;
  }
  const article = await prisma.article.findFirst({
    where: { slug, deletedAt: null },
    include: {
      category: true,
      author: { select: { id: true, name: true } },
      tags: { include: { tag: true } },
    },
  });
  if (!article) {
    return null;
  }
  const audiences = await loadAudienceMap("ARTICLE", [article.id]);
  const allowed = canReadPublishedContent({
    user,
    targetGroups: audiences.get(article.id) ?? [],
    moduleEnabled: true,
    status: article.status,
    moduleKey: "news",
  });
  if (!allowed) {
    return null;
  }
  return article;
}

export async function listManagedArticles(user: CurrentUser, options?: { trash?: boolean }) {
  const articles = await prisma.article.findMany({
    where: options?.trash ? { deletedAt: { not: null } } : { deletedAt: null },
    orderBy: { updatedAt: "desc" },
    include: {
      category: true,
      tags: { include: { tag: true } },
    },
  });
  const audiences = await loadAudienceMap(
    "ARTICLE",
    articles.map((article) => article.id),
  );
  return articles.filter((article) =>
    canPreviewContent({
      user,
      targetGroups: audiences.get(article.id) ?? [],
      moduleEnabled: true,
      status: article.status,
      moduleKey: "news",
    }),
  );
}

export async function getManagedArticle(user: CurrentUser, id: string) {
  if (!isUuid(id)) {
    return null;
  }
  const article = await prisma.article.findFirst({
    where: { id, deletedAt: null },
    include: {
      category: true,
      tags: { include: { tag: true } },
    },
  });
  if (!article) {
    return null;
  }
  const audiences = await loadAudienceMap("ARTICLE", [article.id]);
  if (
    !canPreviewContent({
      user,
      targetGroups: audiences.get(article.id) ?? [],
      moduleEnabled: true,
      status: article.status,
      moduleKey: "news",
    })
  ) {
    return null;
  }
  const [groupRows, videoAsset] = await Promise.all([
    prisma.contentAudience.findMany({
      where: { entityType: "ARTICLE", entityId: article.id },
      select: { groupId: true },
    }),
    article.coverVideoMediaId
      ? prisma.mediaAsset.findFirst({
          where: { id: article.coverVideoMediaId, kind: "VIDEO", deletedAt: null },
          select: { durationSeconds: true },
        })
      : Promise.resolve(null),
  ]);
  const groupIds = groupRows.map((row) => row.groupId);
  return {
    ...article,
    groupIds,
    coverVideoDurationSeconds: videoAsset?.durationSeconds ?? null,
  };
}

async function uniqueArticleSlug(base: string, excludeId?: string): Promise<string> {
  let slug = slugifyTitle(base);
  let suffix = 2;
  while (true) {
    const existing = await prisma.article.findUnique({ where: { slug } });
    if (!existing || existing.id === excludeId) {
      return slug;
    }
    slug = `${slugifyTitle(base)}-${suffix}`;
    suffix += 1;
  }
}

export async function createArticle(input: {
  user: CurrentUser;
  title: string;
  slug?: string;
  perex: string;
  body: unknown;
  categoryId?: string | null;
  tags: string[];
  groupIds: string[];
  isMandatory: boolean;
  coverMediaId?: string | null;
  coverVideoMediaId?: string | null;
}) {
  const body = parseBlockNoteBody(input.body) ?? EMPTY_BLOCKNOTE_BODY;
  const validation = validateBlockNoteContent(body);
  if (!validation.ok) {
    return { ok: false as const, issue: validation.issue };
  }

  let resolvedCategoryId: string | null = null;
  const rawCategoryId = typeof input.categoryId === "string" ? input.categoryId.trim() : "";
  if (rawCategoryId) {
    if (!isUuid(rawCategoryId)) {
      return { ok: false as const, issue: "invalid_category" };
    }
    const category = await prisma.category.findFirst({
      where: { id: rawCategoryId, isActive: true },
      select: { id: true },
    });
    if (!category) {
      return { ok: false as const, issue: "invalid_category" };
    }
    resolvedCategoryId = category.id;
  }

  const slug = await uniqueArticleSlug(input.slug?.trim() || input.title);
  const article = await prisma.article.create({
    data: {
      title: input.title.trim(),
      slug,
      perex: input.perex.trim(),
      body: body as Prisma.InputJsonValue,
      categoryId: resolvedCategoryId,
      authorId: input.user.id,
      isMandatory: input.isMandatory,
      coverPath: input.coverMediaId ?? null,
      coverVideoMediaId: input.coverVideoMediaId ?? null,
      status: "DRAFT",
    },
  });
  const mediaResult = await validateAndAttachBodyMedia({
    user: input.user,
    entityType: "ARTICLE",
    entityId: article.id,
    body,
    coverVideoMediaId: input.coverVideoMediaId,
  });
  if (!mediaResult.ok) {
    await prisma.article.delete({ where: { id: article.id } });
    return { ok: false as const, issue: mediaResult.issue };
  }
  if (input.coverMediaId) {
    const coverResult = await validateAndAttachMediaIds({
      user: input.user,
      entityType: "ARTICLE",
      entityId: article.id,
      mediaIds: [input.coverMediaId],
      expectedKind: "IMAGE",
    });
    if (!coverResult.ok) {
      await prisma.article.delete({ where: { id: article.id } });
      return { ok: false as const, issue: coverResult.issue };
    }
  }
  const tagResult = await replaceArticleTags(article.id, input.tags);
  if (!tagResult.ok) {
    await prisma.article.delete({ where: { id: article.id } });
    return { ok: false as const, issue: tagResult.issue };
  }
  await replaceAudience("ARTICLE", article.id, input.groupIds);
  await syncArticleIndexSafe(article.id, input.user.id);
  return { ok: true as const, article };
}

export async function updateArticle(input: {
  user: CurrentUser;
  id: string;
  title?: string;
  perex?: string;
  body?: unknown;
  categoryId?: string | null;
  tags?: string[];
  groupIds?: string[];
  isMandatory?: boolean;
  coverMediaId?: string | null;
  coverVideoMediaId?: string | null;
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  requireNewConfirmation?: boolean;
}) {
  const existing = await getManagedArticle(input.user, input.id);
  if (!existing) {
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

  if (input.coverMediaId) {
    const coverResult = await validateAndAttachMediaIds({
      user: input.user,
      entityType: "ARTICLE",
      entityId: existing.id,
      mediaIds: [input.coverMediaId],
      expectedKind: "IMAGE",
    });
    if (!coverResult.ok) {
      return { ok: false as const, issue: coverResult.issue };
    }
  }

  if (input.coverVideoMediaId) {
    const videoResult = await validateAndAttachMediaIds({
      user: input.user,
      entityType: "ARTICLE",
      entityId: existing.id,
      mediaIds: [input.coverVideoMediaId],
      expectedKind: "VIDEO",
    });
    if (!videoResult.ok) {
      return { ok: false as const, issue: videoResult.issue };
    }
  }

  let bodyJson: Prisma.InputJsonValue | undefined;
  if (input.body !== undefined) {
    const parsed = parseBlockNoteBody(input.body);
    if (!parsed) {
      return { ok: false as const, issue: "invalid_body" };
    }
    const validation = validateBlockNoteContent(parsed);
    if (!validation.ok) {
      return { ok: false as const, issue: validation.issue };
    }
    const mediaResult = await validateAndAttachBodyMedia({
      user: input.user,
      entityType: "ARTICLE",
      entityId: existing.id,
      body: parsed,
    });
    if (!mediaResult.ok) {
      return { ok: false as const, issue: mediaResult.issue };
    }
    bodyJson = parsed as Prisma.InputJsonValue;
  }

  const title = input.title?.trim() ?? existing.title;
  const bodyChanged = input.body !== undefined && JSON.stringify(input.body) !== JSON.stringify(existing.body);
  const version = nextArticleVersion({
    currentVersion: existing.version,
    wasPublished: existing.status === "PUBLISHED" || input.status === "PUBLISHED",
    titleChanged: title !== existing.title,
    bodyChanged,
    mandatoryChanged: input.isMandatory !== undefined && input.isMandatory !== existing.isMandatory,
    requireNewConfirmation: input.requireNewConfirmation === true,
  });

  const status = input.status ?? existing.status;
  const dates = lifecycleDatesForStatus({
    nextStatus: status,
    previousStatus: existing.status,
    publishedAt: existing.publishedAt,
    archivedAt: existing.archivedAt,
  });
  const article = await prisma.article.update({
    where: { id: existing.id },
    data: {
      title,
      slug: title !== existing.title ? await uniqueArticleSlug(title, existing.id) : existing.slug,
      perex: input.perex?.trim() ?? existing.perex,
      body: bodyJson ?? (existing.body as Prisma.InputJsonValue),
      categoryId: nextCategoryId !== undefined ? nextCategoryId : existing.categoryId,
      isMandatory: input.isMandatory ?? existing.isMandatory,
      coverPath: input.coverMediaId !== undefined ? input.coverMediaId : existing.coverPath,
      coverVideoMediaId:
        input.coverVideoMediaId !== undefined ? input.coverVideoMediaId : existing.coverVideoMediaId,
      status,
      version,
      publishedAt: dates.publishedAt,
      archivedAt: dates.archivedAt,
    },
  });

  if (input.tags) {
    const tagResult = await replaceArticleTags(article.id, input.tags);
    if (!tagResult.ok) {
      return { ok: false as const, issue: tagResult.issue };
    }
  }
  if (input.groupIds) {
    await replaceAudience("ARTICLE", article.id, input.groupIds);
  }
  if (status === "PUBLISHED" && existing.status !== "PUBLISHED") {
    await writeAuditLog({
      actorId: input.user.id,
      action: "ARTICLE_PUBLISH",
      entityType: "Article",
      entityId: article.id,
      payload: { version: article.version, isMandatory: article.isMandatory },
    });
    if (article.isMandatory) {
      const audiences = await loadAudienceMap("ARTICLE", [article.id]);
      const groups = audiences.get(article.id) ?? [];
      const audienceSummary =
        groups.length === 0
          ? "celá firma"
          : groups.map((group) => `${group.category}:${group.code}`).join(", ");
      void notifyMandatoryNewsSafe(
        {
          title: article.title,
          url: `/aktuality/${article.slug}`,
          audienceSummary,
          targeted: groups.length > 0,
        },
        input.user.id,
        article.id,
      );
    }
  }
  await syncArticleIndexSafe(article.id, input.user.id);
  return { ok: true as const, article };
}

export async function softDeleteArticle(user: CurrentUser, id: string) {
  const { moveContentToTrash } = await import("@/features/admin/trash-service");
  const result = await moveContentToTrash({ user, entityType: "ARTICLE", id });
  return result.ok;
}
