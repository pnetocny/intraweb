import { UNCATEGORIZED_CATEGORY_VALUE } from "@/lib/content-query";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { loadAudienceMap } from "@/lib/audience";
import { canPreviewContent } from "@/lib/content-access";
import { hasEditorPermission } from "@/lib/permissions";
import { MAX_TAGS_PER_ITEM, normalizeTagSlug } from "@/lib/tags";
import { upsertTagsByNames } from "@/lib/tag-store";
import { syncArticleIndexSafe, syncDocumentIndexSafe, syncPageIndexSafe } from "@/lib/rag/lifecycle";
import { moveContentToTrash, restoreContentFromTrash } from "@/features/admin/trash-service";
import type { CurrentUser } from "@/lib/current-user";
import { isUuid } from "@/lib/uuid";
import { lifecycleDatesForStatus } from "@/lib/content-lifecycle";

export type BulkModule = "articles" | "documents" | "pages";
export type BulkAction =
  | "archive"
  | "trash"
  | "restore"
  | "addTag"
  | "removeTag"
  | "publish"
  | "draft"
  | "setCategory";

export type BulkItemError = {
  id: string;
  issue: string;
};

export type BulkResult = {
  updated: number;
  skipped: number;
  errors: BulkItemError[];
};

function moduleKey(module: BulkModule): "news" | "documents" | "pages" {
  if (module === "articles") {
    return "news";
  }
  if (module === "pages") {
    return "pages";
  }
  return "documents";
}

function requiredAction(action: BulkAction): "canEdit" | "canDelete" | "canPublish" {
  if (action === "trash" || action === "restore") {
    return "canDelete";
  }
  if (action === "publish") {
    return "canPublish";
  }
  return "canEdit";
}

function trashEntity(module: BulkModule): "ARTICLE" | "DOCUMENT" | "PAGE" {
  if (module === "articles") {
    return "ARTICLE";
  }
  if (module === "pages") {
    return "PAGE";
  }
  return "DOCUMENT";
}

export async function runBulkContentAction(input: {
  user: CurrentUser;
  module: BulkModule;
  ids: string[];
  action: BulkAction;
  tag?: string;
  categoryId?: string | null;
}): Promise<BulkResult> {
  const result: BulkResult = { updated: 0, skipped: 0, errors: [] };
  const uniqueIds = [...new Set(input.ids.filter((id) => isUuid(id)))];
  const permission = requiredAction(input.action);
  if (!hasEditorPermission(input.user, moduleKey(input.module), permission)) {
    return {
      updated: 0,
      skipped: uniqueIds.length,
      errors: uniqueIds.map((id) => ({ id, issue: "forbidden" })),
    };
  }

  const tagName = input.tag?.trim() ?? "";
  if (
    input.module === "pages" &&
    (input.action === "addTag" || input.action === "removeTag" || input.action === "setCategory")
  ) {
    return {
      updated: 0,
      skipped: uniqueIds.length,
      errors: uniqueIds.map((id) => ({ id, issue: "unsupported" })),
    };
  }

  if ((input.action === "addTag" || input.action === "removeTag") && !normalizeTagSlug(tagName)) {
    return {
      updated: 0,
      skipped: uniqueIds.length,
      errors: uniqueIds.map((id) => ({ id, issue: "invalid_tag" })),
    };
  }

  let targetCategoryId: string | null = null;
  if (input.action === "setCategory") {
    const rawCat = input.categoryId === null ? UNCATEGORIZED_CATEGORY_VALUE : (input.categoryId?.trim() ?? "");
    if (rawCat === UNCATEGORIZED_CATEGORY_VALUE) {
      targetCategoryId = null;
    } else {
      if (!rawCat || !isUuid(rawCat)) {
        return {
          updated: 0,
          skipped: uniqueIds.length,
          errors: uniqueIds.map((id) => ({ id, issue: "invalid_category" })),
        };
      }
      const activeCategory = await prisma.category.findFirst({
        where: { id: rawCat, isActive: true },
        select: { id: true },
      });
      if (!activeCategory) {
        return {
          updated: 0,
          skipped: uniqueIds.length,
          errors: uniqueIds.map((id) => ({ id, issue: "invalid_category" })),
        };
      }
      targetCategoryId = activeCategory.id;
    }
  }

  for (const id of uniqueIds) {
    const outcome = await applyBulkItem({
      user: input.user,
      module: input.module,
      id,
      action: input.action,
      tag: tagName,
      categoryId: targetCategoryId,
    });
    if (outcome === "updated") {
      result.updated += 1;
    } else {
      result.skipped += 1;
      result.errors.push({ id, issue: outcome });
    }
  }

  await writeAuditLog({
    actorId: input.user.id,
    action: "CONTENT_BULK",
    entityType: input.module === "articles" ? "Article" : input.module === "pages" ? "Page" : "Document",
    payload: {
      bulkAction: input.action,
      tag: tagName || null,
      categoryId: input.action === "setCategory" ? targetCategoryId : null,
      updated: result.updated,
      skipped: result.skipped,
      errors: result.errors,
    },
  });

  return result;
}

async function applyBulkItem(input: {
  user: CurrentUser;
  module: BulkModule;
  id: string;
  action: BulkAction;
  tag: string;
  categoryId: string | null;
}): Promise<"updated" | string> {
  if (input.action === "trash") {
    if (input.module === "pages") {
      const { trashPageWithChildren } = await import("@/features/pages/page-service");
      const moved = await trashPageWithChildren({
        user: input.user,
        id: input.id,
        childrenAction: "detach",
      });
      return moved.ok ? "updated" : moved.issue;
    }
    if (input.module === "articles") {
      const movedArticle = await moveContentToTrash({
        user: input.user,
        entityType: "ARTICLE",
        id: input.id,
      });
      if (movedArticle.ok) {
        return "updated";
      }
      if (movedArticle.issue === "not_found") {
        const movedPoll = await moveContentToTrash({
          user: input.user,
          entityType: "POLL",
          id: input.id,
        });
        return movedPoll.ok ? "updated" : movedPoll.issue;
      }
      return movedArticle.issue;
    }
    const moved = await moveContentToTrash({
      user: input.user,
      entityType: trashEntity(input.module),
      id: input.id,
    });
    return moved.ok ? "updated" : moved.issue;
  }
  if (input.action === "restore") {
    if (input.module === "articles") {
      const restoredArticle = await restoreContentFromTrash({
        user: input.user,
        entityType: "ARTICLE",
        id: input.id,
      });
      if (restoredArticle.ok) {
        return "updated";
      }
      if (restoredArticle.issue === "not_found") {
        const restoredPoll = await restoreContentFromTrash({
          user: input.user,
          entityType: "POLL",
          id: input.id,
        });
        return restoredPoll.ok ? "updated" : restoredPoll.issue;
      }
      return restoredArticle.issue;
    }
    const restored = await restoreContentFromTrash({
      user: input.user,
      entityType: trashEntity(input.module),
      id: input.id,
    });
    return restored.ok ? "updated" : restored.issue;
  }

  if (input.module === "pages") {
    const page = await prisma.page.findFirst({
      where: { id: input.id, deletedAt: null },
    });
    if (!page) {
      return "not_found";
    }
    const audiences = await loadAudienceMap("PAGE", [page.id]);
    if (
      !canPreviewContent({
        user: input.user,
        targetGroups: audiences.get(page.id) ?? [],
        moduleEnabled: true,
        status: page.status,
        moduleKey: "pages",
      })
    ) {
      return "not_found";
    }
    if (input.action === "archive") {
      if (page.status === "ARCHIVED") {
        return "already_archived";
      }
      const dates = lifecycleDatesForStatus({
        nextStatus: "ARCHIVED",
        previousStatus: page.status,
        publishedAt: page.publishedAt,
        archivedAt: page.archivedAt,
      });
      await prisma.page.update({
        where: { id: page.id },
        data: { status: "ARCHIVED", publishedAt: dates.publishedAt, archivedAt: dates.archivedAt },
      });
      await syncPageIndexSafe(page.id, input.user.id);
      await writeAuditLog({
        actorId: input.user.id,
        action: "PAGE_ARCHIVE",
        entityType: "Page",
        entityId: page.id,
      });
      return "updated";
    }
    if (input.action === "publish") {
      const dates = lifecycleDatesForStatus({
        nextStatus: "PUBLISHED",
        previousStatus: page.status,
        publishedAt: page.publishedAt,
        archivedAt: page.archivedAt,
      });
      await prisma.page.update({
        where: { id: page.id },
        data: { status: "PUBLISHED", publishedAt: dates.publishedAt, archivedAt: dates.archivedAt },
      });
      await syncPageIndexSafe(page.id, input.user.id);
      await writeAuditLog({
        actorId: input.user.id,
        action: "PAGE_PUBLISH",
        entityType: "Page",
        entityId: page.id,
      });
      return "updated";
    }
    if (input.action === "draft") {
      const dates = lifecycleDatesForStatus({
        nextStatus: "DRAFT",
        previousStatus: page.status,
        publishedAt: page.publishedAt,
        archivedAt: page.archivedAt,
      });
      await prisma.page.update({
        where: { id: page.id },
        data: { status: "DRAFT", publishedAt: dates.publishedAt, archivedAt: dates.archivedAt },
      });
      await syncPageIndexSafe(page.id, input.user.id);
      await writeAuditLog({
        actorId: input.user.id,
        action: "PAGE_DRAFT",
        entityType: "Page",
        entityId: page.id,
      });
      return "updated";
    }
    return "unsupported";
  }

  if (input.module === "articles") {
    const article = await prisma.article.findFirst({
      where: { id: input.id, deletedAt: null },
      include: { tags: { include: { tag: true } } },
    });
    if (!article) {
      const poll = await prisma.poll.findFirst({
        where: { id: input.id, deletedAt: null },
      });
      if (!poll) {
        return "not_found";
      }
      const pollAudiences = await loadAudienceMap("POLL", [poll.id]);
      if (
        !canPreviewContent({
          user: input.user,
          targetGroups: pollAudiences.get(poll.id) ?? [],
          moduleEnabled: true,
          status: poll.status,
          moduleKey: "news",
        })
      ) {
        return "not_found";
      }
      if (input.action === "publish") {
        if (!hasEditorPermission(input.user, "news", "canPublish")) {
          return "forbidden";
        }
        if (poll.status === "PUBLISHED" && poll.publishedAt && !poll.archivedAt) {
          return "already_published";
        }
        const dates = lifecycleDatesForStatus({
          nextStatus: "PUBLISHED",
          previousStatus: poll.status,
          publishedAt: poll.publishedAt,
          archivedAt: poll.archivedAt,
        });
        await prisma.poll.update({
          where: { id: poll.id },
          data: { status: "PUBLISHED", publishedAt: dates.publishedAt, archivedAt: dates.archivedAt },
        });
        await writeAuditLog({
          actorId: input.user.id,
          action: "POLL_PUBLISH",
          entityType: "Poll",
          entityId: poll.id,
          payload: { bulk: true },
        });
        return "updated";
      }
      if (input.action === "archive") {
        if (poll.status === "ARCHIVED") {
          return "already_archived";
        }
        const dates = lifecycleDatesForStatus({
          nextStatus: "ARCHIVED",
          previousStatus: poll.status,
          publishedAt: poll.publishedAt,
          archivedAt: poll.archivedAt,
        });
        await prisma.poll.update({
          where: { id: poll.id },
          data: { status: "ARCHIVED", publishedAt: dates.publishedAt, archivedAt: dates.archivedAt },
        });
        await writeAuditLog({
          actorId: input.user.id,
          action: "POLL_UPDATE",
          entityType: "Poll",
          entityId: poll.id,
          payload: { status: "ARCHIVED", bulk: true },
        });
        return "updated";
      }
      if (input.action === "setCategory") {
        if (poll.categoryId === input.categoryId) {
          return "already_in_category";
        }
        await prisma.poll.update({
          where: { id: poll.id },
          data: { categoryId: input.categoryId },
        });
        await writeAuditLog({
          actorId: input.user.id,
          action: "POLL_UPDATE",
          entityType: "Poll",
          entityId: poll.id,
          payload: { categoryId: input.categoryId, bulk: true },
        });
        return "updated";
      }
      return "unsupported";
    }
    const audiences = await loadAudienceMap("ARTICLE", [article.id]);
    if (
      !canPreviewContent({
        user: input.user,
        targetGroups: audiences.get(article.id) ?? [],
        moduleEnabled: true,
        status: article.status,
        moduleKey: "news",
      })
    ) {
      return "not_found";
    }
    if (input.action === "publish") {
      if (!hasEditorPermission(input.user, "news", "canPublish")) {
        return "forbidden";
      }
      if (article.status === "PUBLISHED" && article.publishedAt && !article.archivedAt) {
        return "already_published";
      }
      const dates = lifecycleDatesForStatus({
        nextStatus: "PUBLISHED",
        previousStatus: article.status,
        publishedAt: article.publishedAt,
        archivedAt: article.archivedAt,
      });
      await prisma.article.update({
        where: { id: article.id },
        data: { status: "PUBLISHED", publishedAt: dates.publishedAt, archivedAt: dates.archivedAt },
      });
      await syncArticleIndexSafe(article.id, input.user.id);
      await writeAuditLog({
        actorId: input.user.id,
        action: "ARTICLE_PUBLISH",
        entityType: "Article",
        entityId: article.id,
        payload: { bulk: true, version: article.version, isMandatory: article.isMandatory },
      });
      return "updated";
    }
    if (input.action === "archive") {
      if (article.status === "ARCHIVED") {
        return "already_archived";
      }
      const dates = lifecycleDatesForStatus({
        nextStatus: "ARCHIVED",
        previousStatus: article.status,
        publishedAt: article.publishedAt,
        archivedAt: article.archivedAt,
      });
      await prisma.article.update({
        where: { id: article.id },
        data: { status: "ARCHIVED", publishedAt: dates.publishedAt, archivedAt: dates.archivedAt },
      });
      await syncArticleIndexSafe(article.id, input.user.id);
      await writeAuditLog({
        actorId: input.user.id,
        action: "ARTICLE_ARCHIVE",
        entityType: "Article",
        entityId: article.id,
      });
      return "updated";
    }
    if (input.action === "setCategory") {
      if (article.categoryId === input.categoryId) {
        return "already_in_category";
      }
      await prisma.article.update({
        where: { id: article.id },
        data: { categoryId: input.categoryId },
      });
      await syncArticleIndexSafe(article.id, input.user.id);
      await writeAuditLog({
        actorId: input.user.id,
        action: "ARTICLE_CATEGORY_UPDATE",
        entityType: "Article",
        entityId: article.id,
        payload: { categoryId: input.categoryId, bulk: true },
      });
      return "updated";
    }
    if (input.action !== "addTag" && input.action !== "removeTag") {
      return "unsupported";
    }
    return applyArticleTag(article.id, article.tags.map((row) => row.tag), input.action, input.tag, input.user.id);
  }

  const document = await prisma.document.findFirst({
    where: { id: input.id, deletedAt: null },
    include: { tags: { include: { tag: true } } },
  });
  if (!document) {
    return "not_found";
  }
  const audiences = await loadAudienceMap("DOCUMENT", [document.id]);
  if (
    !canPreviewContent({
      user: input.user,
      targetGroups: audiences.get(document.id) ?? [],
      moduleEnabled: true,
      status: document.status,
      moduleKey: "documents",
    })
  ) {
    return "not_found";
  }
  if (input.action === "publish") {
    if (!hasEditorPermission(input.user, "documents", "canPublish")) {
      return "forbidden";
    }
    if (document.status === "PUBLISHED" && document.publishedAt && !document.archivedAt) {
      return "already_published";
    }
    const dates = lifecycleDatesForStatus({
      nextStatus: "PUBLISHED",
      previousStatus: document.status,
      publishedAt: document.publishedAt,
      archivedAt: document.archivedAt,
    });
    await prisma.document.update({
      where: { id: document.id },
      data: { status: "PUBLISHED", publishedAt: dates.publishedAt, archivedAt: dates.archivedAt },
    });
    await syncDocumentIndexSafe(document.id, input.user.id);
    await writeAuditLog({
      actorId: input.user.id,
      action: "DOCUMENT_PUBLISH",
      entityType: "Document",
      entityId: document.id,
      payload: { bulk: true },
    });
    return "updated";
  }
  if (input.action === "draft") {
    if (document.status === "DRAFT") {
      return "already_draft";
    }
    const dates = lifecycleDatesForStatus({
      nextStatus: "DRAFT",
      previousStatus: document.status,
      publishedAt: document.publishedAt,
      archivedAt: document.archivedAt,
    });
    await prisma.document.update({
      where: { id: document.id },
      data: { status: "DRAFT", publishedAt: dates.publishedAt, archivedAt: dates.archivedAt },
    });
    await syncDocumentIndexSafe(document.id, input.user.id);
    await writeAuditLog({
      actorId: input.user.id,
      action: "DOCUMENT_DRAFT",
      entityType: "Document",
      entityId: document.id,
      payload: { bulk: true },
    });
    return "updated";
  }
  if (input.action === "archive") {
    if (document.status === "ARCHIVED") {
      return "already_archived";
    }
    const dates = lifecycleDatesForStatus({
      nextStatus: "ARCHIVED",
      previousStatus: document.status,
      publishedAt: document.publishedAt,
      archivedAt: document.archivedAt,
    });
    await prisma.document.update({
      where: { id: document.id },
      data: { status: "ARCHIVED", publishedAt: dates.publishedAt, archivedAt: dates.archivedAt },
    });
    await syncDocumentIndexSafe(document.id, input.user.id);
    await writeAuditLog({
      actorId: input.user.id,
      action: "DOCUMENT_ARCHIVE",
      entityType: "Document",
      entityId: document.id,
    });
    return "updated";
  }
  if (input.action === "setCategory") {
    if (document.categoryId === input.categoryId) {
      return "already_in_category";
    }
    await prisma.document.update({
      where: { id: document.id },
      data: { categoryId: input.categoryId },
    });
    await syncDocumentIndexSafe(document.id, input.user.id);
    await writeAuditLog({
      actorId: input.user.id,
      action: "DOCUMENT_CATEGORY_UPDATE",
      entityType: "Document",
      entityId: document.id,
      payload: { categoryId: input.categoryId, bulk: true },
    });
    return "updated";
  }
  if (input.action !== "addTag" && input.action !== "removeTag") {
    return "unsupported";
  }
  return applyDocumentTag(document.id, document.tags.map((row) => row.tag), input.action, input.tag, input.user.id);
}

async function applyArticleTag(
  articleId: string,
  current: Array<{ id: string; slug: string; name: string }>,
  action: "addTag" | "removeTag",
  tagName: string,
  actorId: string,
): Promise<"updated" | string> {
  const slug = normalizeTagSlug(tagName);
  if (action === "removeTag") {
    const existing = current.find((tag) => tag.slug === slug);
    if (!existing) {
      return "tag_missing";
    }
    await prisma.articleTag.deleteMany({ where: { articleId, tagId: existing.id } });
    await syncArticleIndexSafe(articleId, actorId);
    await writeAuditLog({
      actorId,
      action: "ARTICLE_TAG_REMOVE",
      entityType: "Article",
      entityId: articleId,
      payload: { slug },
    });
    return "updated";
  }
  if (current.some((tag) => tag.slug === slug)) {
    return "tag_exists";
  }
  if (current.length >= MAX_TAGS_PER_ITEM) {
    return "max_tags";
  }
  const upserted = await upsertTagsByNames([tagName]);
  if (!upserted.ok || !upserted.tagIds[0]) {
    return upserted.ok ? "invalid_tag" : upserted.issue;
  }
  await prisma.articleTag.create({ data: { articleId, tagId: upserted.tagIds[0] } });
  await syncArticleIndexSafe(articleId, actorId);
  await writeAuditLog({
    actorId,
    action: "ARTICLE_TAG_ADD",
    entityType: "Article",
    entityId: articleId,
    payload: { slug },
  });
  return "updated";
}

async function applyDocumentTag(
  documentId: string,
  current: Array<{ id: string; slug: string; name: string }>,
  action: "addTag" | "removeTag",
  tagName: string,
  actorId: string,
): Promise<"updated" | string> {
  const slug = normalizeTagSlug(tagName);
  if (action === "removeTag") {
    const existing = current.find((tag) => tag.slug === slug);
    if (!existing) {
      return "tag_missing";
    }
    await prisma.documentTag.deleteMany({ where: { documentId, tagId: existing.id } });
    await syncDocumentIndexSafe(documentId, actorId);
    await writeAuditLog({
      actorId,
      action: "DOCUMENT_TAG_REMOVE",
      entityType: "Document",
      entityId: documentId,
      payload: { slug },
    });
    return "updated";
  }
  if (current.some((tag) => tag.slug === slug)) {
    return "tag_exists";
  }
  if (current.length >= MAX_TAGS_PER_ITEM) {
    return "max_tags";
  }
  const upserted = await upsertTagsByNames([tagName]);
  if (!upserted.ok || !upserted.tagIds[0]) {
    return upserted.ok ? "invalid_tag" : upserted.issue;
  }
  await prisma.documentTag.create({ data: { documentId, tagId: upserted.tagIds[0] } });
  await syncDocumentIndexSafe(documentId, actorId);
  await writeAuditLog({
    actorId,
    action: "DOCUMENT_TAG_ADD",
    entityType: "Document",
    entityId: documentId,
    payload: { slug },
  });
  return "updated";
}
