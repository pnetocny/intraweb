import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { loadAudienceMap } from "@/lib/audience";
import { canPreviewContent } from "@/lib/content-access";
import { hasEditorPermission } from "@/lib/permissions";
import { deleteMediaFile } from "@/lib/media-uploads";
import { deleteStoredFile } from "@/lib/uploads";
import {
  removeArticleIndexSafe,
  removeDocumentIndexSafe,
  removePageIndexSafe,
  syncArticleIndexSafe,
  syncDocumentIndexSafe,
  syncPageIndexSafe,
} from "@/lib/rag/lifecycle";
import { normalizeSiblingSortOrders } from "@/features/pages/page-service";
import type { CurrentUser } from "@/lib/current-user";
import { isUuid } from "@/lib/uuid";

export type TrashEntityType = "ARTICLE" | "DOCUMENT" | "PAGE" | "FORM" | "POLL";

type TrashRecord = {
  id: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  deletedAt: Date | null;
  storagePath?: string;
  parentId?: string | null;
  sortOrder?: number;
  coverVideoMediaId?: string | null;
  coverMediaId?: string | null;
};

function moduleKeyFor(entityType: TrashEntityType): "news" | "documents" | "pages" | "forms" {
  if (entityType === "DOCUMENT") {
    return "documents";
  }
  if (entityType === "FORM") {
    return "forms";
  }
  if (entityType === "PAGE") {
    return "pages";
  }
  return "news";
}

async function loadTrashRecord(entityType: TrashEntityType, id: string): Promise<TrashRecord | null> {
  if (!isUuid(id)) {
    return null;
  }
  if (entityType === "ARTICLE") {
    return prisma.article.findUnique({
      where: { id },
      select: { id: true, status: true, deletedAt: true, coverVideoMediaId: true },
    });
  }
  if (entityType === "DOCUMENT") {
    return prisma.document.findUnique({
      where: { id },
      select: { id: true, status: true, deletedAt: true, storagePath: true },
    });
  }
  if (entityType === "PAGE") {
    return prisma.page.findUnique({
      where: { id },
      select: { id: true, status: true, deletedAt: true, parentId: true, sortOrder: true },
    });
  }
  if (entityType === "POLL") {
    return prisma.poll.findUnique({
      where: { id },
      select: { id: true, status: true, deletedAt: true, coverMediaId: true },
    });
  }
  return prisma.formDefinition.findUnique({
    where: { id },
    select: { id: true, status: true, deletedAt: true },
  });
}

async function canPreviewTrashItem(user: CurrentUser, entityType: TrashEntityType, record: TrashRecord): Promise<boolean> {
  const audiences = await loadAudienceMap(entityType, [record.id]);
  return canPreviewContent({
    user,
    targetGroups: audiences.get(record.id) ?? [],
    moduleEnabled: true,
    status: record.status,
    moduleKey: moduleKeyFor(entityType),
  });
}

async function setDeletedAt(entityType: TrashEntityType, id: string, deletedAt: Date | null): Promise<void> {
  if (entityType === "ARTICLE") {
    await prisma.article.update({ where: { id }, data: { deletedAt } });
    return;
  }
  if (entityType === "DOCUMENT") {
    await prisma.document.update({ where: { id }, data: { deletedAt } });
    return;
  }
  if (entityType === "PAGE") {
    await prisma.page.update({ where: { id }, data: { deletedAt } });
    return;
  }
  if (entityType === "POLL") {
    await prisma.poll.update({ where: { id }, data: { deletedAt } });
    return;
  }
  await prisma.formDefinition.update({ where: { id }, data: { deletedAt } });
}

async function removeIndex(entityType: TrashEntityType, id: string): Promise<void> {
  if (entityType === "ARTICLE") {
    await removeArticleIndexSafe(id);
  }
  if (entityType === "DOCUMENT") {
    await removeDocumentIndexSafe(id);
  }
  if (entityType === "PAGE") {
    await removePageIndexSafe(id);
  }
}

async function restoreIndex(entityType: TrashEntityType, id: string, status: TrashRecord["status"], actorId: string): Promise<void> {
  if (status !== "PUBLISHED") {
    return;
  }
  if (entityType === "ARTICLE") {
    await syncArticleIndexSafe(id, actorId);
  }
  if (entityType === "DOCUMENT") {
    await syncDocumentIndexSafe(id, actorId);
  }
  if (entityType === "PAGE") {
    await syncPageIndexSafe(id, actorId);
  }
}

export async function moveContentToTrash(input: {
  user: CurrentUser;
  entityType: TrashEntityType;
  id: string;
}): Promise<{ ok: true } | { ok: false; issue: "not_found" | "forbidden" }> {
  if (!hasEditorPermission(input.user, moduleKeyFor(input.entityType), "canDelete")) {
    return { ok: false, issue: "forbidden" };
  }
  const record = await loadTrashRecord(input.entityType, input.id);
  if (!record || record.deletedAt) {
    return { ok: false, issue: "not_found" };
  }
  if (!(await canPreviewTrashItem(input.user, input.entityType, record))) {
    return { ok: false, issue: "not_found" };
  }
  if (input.entityType === "PAGE") {
    await prisma.$transaction(async (tx) => {
      await tx.page.update({ where: { id: record.id }, data: { deletedAt: new Date() } });
      await normalizeSiblingSortOrders(tx, record.parentId ?? null);
    });
  } else {
    await setDeletedAt(input.entityType, record.id, new Date());
  }
  await removeIndex(input.entityType, record.id);
  await writeAuditLog({
    actorId: input.user.id,
    action: "CONTENT_TRASH",
    entityType: input.entityType,
    entityId: record.id,
    payload: { status: record.status },
  });
  return { ok: true };
}

export async function restoreContentFromTrash(input: {
  user: CurrentUser;
  entityType: TrashEntityType;
  id: string;
}): Promise<{ ok: true } | { ok: false; issue: "not_found" | "forbidden" }> {
  if (!hasEditorPermission(input.user, moduleKeyFor(input.entityType), "canDelete")) {
    return { ok: false, issue: "forbidden" };
  }
  const record = await loadTrashRecord(input.entityType, input.id);
  if (!record || !record.deletedAt) {
    return { ok: false, issue: "not_found" };
  }
  if (!(await canPreviewTrashItem(input.user, input.entityType, record))) {
    return { ok: false, issue: "not_found" };
  }
  if (input.entityType === "PAGE") {
    await prisma.$transaction(async (tx) => {
      let effectiveParentId = record.parentId ?? null;
      if (effectiveParentId) {
        const liveParent = await tx.page.findFirst({
          where: { id: effectiveParentId, deletedAt: null },
          select: { id: true },
        });
        if (!liveParent) {
          effectiveParentId = null;
        }
      }
      await tx.page.update({
        where: { id: record.id },
        data: { deletedAt: null, parentId: effectiveParentId },
      });
      await normalizeSiblingSortOrders(tx, effectiveParentId, {
        movedId: record.id,
        targetPosition:
          typeof record.sortOrder === "number" && record.sortOrder >= 1
            ? record.sortOrder
            : Number.MAX_SAFE_INTEGER,
      });
    });
  } else {
    await setDeletedAt(input.entityType, record.id, null);
  }
  await restoreIndex(input.entityType, record.id, record.status, input.user.id);
  await writeAuditLog({
    actorId: input.user.id,
    action: "CONTENT_RESTORE",
    entityType: input.entityType,
    entityId: record.id,
    payload: { status: record.status, reindexed: record.status === "PUBLISHED" },
  });
  return { ok: true };
}

async function deleteAttachedMedia(
  entityType: TrashEntityType,
  entityId: string,
  extraMediaIds: Array<string | null | undefined> = [],
): Promise<void> {
  if (entityType === "DOCUMENT") {
    return;
  }
  const extraIds = extraMediaIds.filter((id): id is string => typeof id === "string" && isUuid(id));
  const assets = await prisma.mediaAsset.findMany({
    where:
      extraIds.length > 0
        ? { OR: [{ entityType, entityId }, { id: { in: extraIds } }] }
        : { entityType, entityId },
    select: { id: true, storagePath: true },
  });
  for (const asset of assets) {
    await deleteMediaFile(asset.storagePath);
  }
  if (assets.length > 0) {
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assets.map((asset) => asset.id) } } });
  }
}

export async function permanentlyDeleteContent(input: {
  user: CurrentUser;
  entityType: TrashEntityType;
  id: string;
}): Promise<{ ok: true } | { ok: false; issue: "not_found" | "forbidden" | "not_in_trash" }> {
  if (input.user.role !== "ADMIN") {
    return { ok: false, issue: "forbidden" };
  }
  const record = await loadTrashRecord(input.entityType, input.id);
  if (!record) {
    return { ok: false, issue: "not_found" };
  }
  if (!record.deletedAt) {
    return { ok: false, issue: "not_in_trash" };
  }

  const storagePath = record.storagePath;
  await prisma.$transaction(async (tx) => {
    await tx.contentAudience.deleteMany({
      where: { entityType: input.entityType, entityId: record.id },
    });
    if (input.entityType === "ARTICLE") {
      await tx.documentChunk.deleteMany({ where: { articleId: record.id } });
      await tx.articleTag.deleteMany({ where: { articleId: record.id } });
      await tx.readReceipt.deleteMany({ where: { articleId: record.id } });
      await tx.article.delete({ where: { id: record.id } });
      return;
    }
    if (input.entityType === "DOCUMENT") {
      await tx.documentChunk.deleteMany({ where: { documentId: record.id } });
      await tx.documentTag.deleteMany({ where: { documentId: record.id } });
      await tx.document.delete({ where: { id: record.id } });
      return;
    }
    if (input.entityType === "PAGE") {
      await tx.documentChunk.deleteMany({ where: { pageId: record.id } });
      await tx.page.delete({ where: { id: record.id } });
      return;
    }
    if (input.entityType === "POLL") {
      await tx.pollVote.deleteMany({ where: { pollId: record.id } });
      await tx.pollOption.deleteMany({ where: { pollId: record.id } });
      await tx.poll.delete({ where: { id: record.id } });
      return;
    }
    await tx.formSubmission.deleteMany({ where: { formId: record.id } });
    await tx.formDefinition.delete({ where: { id: record.id } });
  });

  if (storagePath) {
    await deleteStoredFile(storagePath);
  }
  await deleteAttachedMedia(input.entityType, record.id, [record.coverVideoMediaId, record.coverMediaId]);
  await writeAuditLog({
    actorId: input.user.id,
    action: "CONTENT_PURGE",
    entityType: input.entityType,
    entityId: record.id,
    payload: { status: record.status },
  });
  return { ok: true };
}

export async function permanentlyDeleteManyContent(input: {
  user: CurrentUser;
  entityType: TrashEntityType;
  ids: string[];
}): Promise<
  | { ok: true; purged: number; skipped: number; errors: Array<{ id: string; issue: string }> }
  | { ok: false; issue: "forbidden" }
> {
  if (input.user.role !== "ADMIN") {
    return { ok: false, issue: "forbidden" };
  }
  const uniqueIds = [...new Set(input.ids.filter((id) => isUuid(id)))];
  let purged = 0;
  const errors: Array<{ id: string; issue: string }> = [];
  for (const id of uniqueIds) {
    const result = await permanentlyDeleteContent({
      user: input.user,
      entityType: input.entityType,
      id,
    });
    if (result.ok) {
      purged += 1;
    } else {
      errors.push({ id, issue: result.issue });
    }
  }
  return { ok: true, purged, skipped: errors.length, errors };
}

export async function countManagedTrash(input: {
  user: CurrentUser;
  entityType: TrashEntityType;
}): Promise<number> {
  const moduleKey = moduleKeyFor(input.entityType);
  if (input.entityType === "ARTICLE") {
    const rows = await prisma.article.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, status: true },
    });
    const audiences = await loadAudienceMap("ARTICLE", rows.map((row) => row.id));
    return rows.filter((row) =>
      canPreviewContent({
        user: input.user,
        targetGroups: audiences.get(row.id) ?? [],
        moduleEnabled: true,
        status: row.status,
        moduleKey,
      }),
    ).length;
  }
  if (input.entityType === "DOCUMENT") {
    const rows = await prisma.document.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, status: true },
    });
    const audiences = await loadAudienceMap("DOCUMENT", rows.map((row) => row.id));
    return rows.filter((row) =>
      canPreviewContent({
        user: input.user,
        targetGroups: audiences.get(row.id) ?? [],
        moduleEnabled: true,
        status: row.status,
        moduleKey,
      }),
    ).length;
  }
  if (input.entityType === "PAGE") {
    const rows = await prisma.page.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, status: true },
    });
    const audiences = await loadAudienceMap("PAGE", rows.map((row) => row.id));
    return rows.filter((row) =>
      canPreviewContent({
        user: input.user,
        targetGroups: audiences.get(row.id) ?? [],
        moduleEnabled: true,
        status: row.status,
        moduleKey,
      }),
    ).length;
  }
  if (input.entityType === "POLL") {
    const rows = await prisma.poll.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, status: true },
    });
    const audiences = await loadAudienceMap("POLL", rows.map((row) => row.id));
    return rows.filter((row) =>
      canPreviewContent({
        user: input.user,
        targetGroups: audiences.get(row.id) ?? [],
        moduleEnabled: true,
        status: row.status,
        moduleKey,
      }),
    ).length;
  }
  const rows = await prisma.formDefinition.findMany({
    where: { deletedAt: { not: null } },
    select: { id: true, status: true },
  });
  const audiences = await loadAudienceMap("FORM", rows.map((row) => row.id));
  return rows.filter((row) =>
    canPreviewContent({
      user: input.user,
      targetGroups: audiences.get(row.id) ?? [],
      moduleEnabled: true,
      status: row.status,
      moduleKey,
    }),
  ).length;
}
