import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { loadAudienceMap } from "@/lib/audience";
import { canPreviewContent } from "@/lib/content-access";
import { hasEditorPermission } from "@/lib/permissions";
import { MAX_TAGS_PER_ITEM, normalizeTagSlug } from "@/lib/tags";
import { upsertTagsByNames } from "@/lib/tag-store";
import { syncArticleIndexSafe, syncDocumentIndexSafe } from "@/lib/rag/lifecycle";
import { moveContentToTrash, restoreContentFromTrash } from "@/features/admin/trash-service";
import type { CurrentUser } from "@/lib/current-user";
import { isUuid } from "@/lib/uuid";

export type BulkModule = "articles" | "documents";
export type BulkAction = "archive" | "trash" | "restore" | "addTag" | "removeTag";

export type BulkItemError = {
  id: string;
  issue: string;
};

export type BulkResult = {
  updated: number;
  skipped: number;
  errors: BulkItemError[];
};

function moduleKey(module: BulkModule): "news" | "documents" {
  return module === "articles" ? "news" : "documents";
}

function requiredAction(action: BulkAction): "canEdit" | "canDelete" {
  return action === "trash" || action === "restore" ? "canDelete" : "canEdit";
}

export async function runBulkContentAction(input: {
  user: CurrentUser;
  module: BulkModule;
  ids: string[];
  action: BulkAction;
  tag?: string;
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
  if ((input.action === "addTag" || input.action === "removeTag") && !normalizeTagSlug(tagName)) {
    return {
      updated: 0,
      skipped: uniqueIds.length,
      errors: uniqueIds.map((id) => ({ id, issue: "invalid_tag" })),
    };
  }

  for (const id of uniqueIds) {
    const outcome = await applyBulkItem({
      user: input.user,
      module: input.module,
      id,
      action: input.action,
      tag: tagName,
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
    entityType: input.module === "articles" ? "Article" : "Document",
    payload: {
      bulkAction: input.action,
      tag: tagName || null,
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
}): Promise<"updated" | string> {
  if (input.action === "trash") {
    const moved = await moveContentToTrash({
      user: input.user,
      entityType: input.module === "articles" ? "ARTICLE" : "DOCUMENT",
      id: input.id,
    });
    return moved.ok ? "updated" : moved.issue;
  }
  if (input.action === "restore") {
    const restored = await restoreContentFromTrash({
      user: input.user,
      entityType: input.module === "articles" ? "ARTICLE" : "DOCUMENT",
      id: input.id,
    });
    return restored.ok ? "updated" : restored.issue;
  }

  if (input.module === "articles") {
    const article = await prisma.article.findFirst({
      where: { id: input.id, deletedAt: null },
      include: { tags: { include: { tag: true } } },
    });
    if (!article) {
      return "not_found";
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
    if (input.action === "archive") {
      if (article.status === "ARCHIVED") {
        return "already_archived";
      }
      await prisma.article.update({ where: { id: article.id }, data: { status: "ARCHIVED" } });
      await syncArticleIndexSafe(article.id, input.user.id);
      await writeAuditLog({
        actorId: input.user.id,
        action: "ARTICLE_ARCHIVE",
        entityType: "Article",
        entityId: article.id,
      });
      return "updated";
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
  if (input.action === "archive") {
    if (document.status === "ARCHIVED") {
      return "already_archived";
    }
    await prisma.document.update({ where: { id: document.id }, data: { status: "ARCHIVED" } });
    await syncDocumentIndexSafe(document.id, input.user.id);
    await writeAuditLog({
      actorId: input.user.id,
      action: "DOCUMENT_ARCHIVE",
      entityType: "Document",
      entityId: document.id,
    });
    return "updated";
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
