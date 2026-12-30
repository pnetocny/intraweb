import { prisma } from "@/lib/db";
import { loadAudienceMap, replaceAudience } from "@/lib/audience";
import { canPreviewContent, canReadPublishedContent, filterReaderContent } from "@/lib/content-access";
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
import { documentTagListWhere } from "@/lib/tag-query";
import { lifecycleDatesForStatus } from "@/lib/content-lifecycle";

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

export async function getDocumentForDownload(input: {
  user: CurrentUser;
  id: string;
  view: "reader" | "adminPreview";
}) {
  const moduleEnabled = await isModuleEnabled("documents");
  if (!moduleEnabled) {
    return null;
  }
  const document = await prisma.document.findFirst({
    where: { id: input.id, deletedAt: null },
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
  categoryId: string;
  tags: string[];
  groupIds: string[];
  isQuickLink: boolean;
  originalName: string;
  mimeType: string;
  bytes: Uint8Array;
  publish: boolean;
  skipRagSync?: boolean;
}) {
  const validation = validateUploadFile({
    originalName: input.originalName,
    mimeType: input.mimeType,
    bytes: input.bytes,
  });
  if (!validation.ok) {
    return { ok: false as const, errors: validation.errors };
  }

  const storagePath = buildStorageFileName(validation.extension);
  await saveUploadBytes(storagePath, input.bytes);

  const document = await prisma.document.create({
    data: {
      title: input.title.trim() || input.originalName,
      description: input.description.trim() || null,
      categoryId: input.categoryId,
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
  if (!input.skipRagSync) {
    await syncDocumentIndexSafe(document.id, input.user.id);
  }
  return { ok: true as const, document };
}

export async function updateDocument(input: {
  user: CurrentUser;
  id: string;
  title?: string;
  description?: string;
  categoryId?: string;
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

  if (input.categoryId) {
    const category = await prisma.category.findFirst({
      where: { id: input.categoryId, isActive: true },
      select: { id: true },
    });
    if (!category) {
      return { ok: false as const, issue: "invalid_category" };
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
      categoryId: input.categoryId ?? existing.categoryId,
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
