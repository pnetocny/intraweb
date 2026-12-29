import { prisma } from "@/lib/db";
import { loadAudienceMap, replaceAudience } from "@/lib/audience";
import { canPreviewContent, canReadPublishedContent, filterReaderContent } from "@/lib/content-access";
import { isModuleEnabled } from "@/lib/modules";
import { replaceDocumentTags } from "@/lib/tag-store";
import {
  buildStorageFileName,
  readStoredFile,
  saveUploadBytes,
  sha256Hex,
  validateUploadFile,
} from "@/lib/uploads";
import { removeDocumentIndexSafe, syncDocumentIndexSafe } from "@/lib/rag/lifecycle";
import type { CurrentUser } from "@/lib/current-user";
import { isUuid } from "@/lib/uuid";
import { documentTagListWhere } from "@/lib/tag-query";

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

export async function listManagedDocuments(user: CurrentUser) {
  const documents = await prisma.document.findMany({
    where: { deletedAt: null },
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

  const document = await prisma.document.update({
    where: { id: existing.id },
    data: {
      title: input.title?.trim() || existing.title,
      description: input.description !== undefined ? input.description.trim() || null : existing.description,
      status: input.status ?? existing.status,
    },
  });
  if (input.groupIds) {
    await replaceAudience("DOCUMENT", document.id, input.groupIds);
  }
  await syncDocumentIndexSafe(document.id, input.user.id);
  return { ok: true as const, document };
}

export async function softDeleteDocument(user: CurrentUser, id: string) {
  if (!isUuid(id)) {
    return false;
  }
  const existing = await prisma.document.findFirst({
    where: { id, deletedAt: null },
  });
  if (!existing) {
    return false;
  }
  const audiences = await loadAudienceMap("DOCUMENT", [existing.id]);
  if (
    !canPreviewContent({
      user,
      targetGroups: audiences.get(existing.id) ?? [],
      moduleEnabled: true,
      status: existing.status,
      moduleKey: "documents",
    })
  ) {
    return false;
  }
  await prisma.document.update({
    where: { id },
    data: { deletedAt: new Date() },
  });
  await removeDocumentIndexSafe(id);
  return true;
}
