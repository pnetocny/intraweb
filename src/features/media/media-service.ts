import path from "node:path";
import { prisma } from "@/lib/db";
import { loadAudienceMap } from "@/lib/audience";
import { canPreviewContent, canReadPublishedContent } from "@/lib/content-access";
import { isModuleEnabled } from "@/lib/modules";
import { hasEditorPermission, type AccessGroup, type AccessUser } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import {
  buildMediaStoragePath,
  readMediaBytes,
  saveMediaBytes,
  validateMediaImage,
  type MediaValidationError,
} from "@/lib/media-uploads";
import { extractMediaIdsFromBody, type BlockNoteBlock } from "@/lib/blocknote-content";
import type { CurrentUser } from "@/lib/current-user";
import { isUuid } from "@/lib/uuid";

export type MediaEntityType = "ARTICLE" | "PAGE" | "FORM";

export function isMediaEntityType(value: unknown): value is MediaEntityType {
  return value === "ARTICLE" || value === "PAGE" || value === "FORM";
}

function moduleKeyForEntity(entityType: MediaEntityType): "news" | "pages" | "forms" {
  if (entityType === "FORM") {
    return "forms";
  }
  if (entityType === "PAGE") {
    return "pages";
  }
  return "news";
}

export function canUserUploadMedia(user: AccessUser | null | undefined, entityType?: MediaEntityType): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  if (entityType) {
    const moduleKey = moduleKeyForEntity(entityType);
    return hasEditorPermission(user, moduleKey, "canCreate") || hasEditorPermission(user, moduleKey, "canEdit");
  }
  return (
    hasEditorPermission(user, "news", "canCreate") ||
    hasEditorPermission(user, "news", "canEdit") ||
    hasEditorPermission(user, "pages", "canCreate") ||
    hasEditorPermission(user, "pages", "canEdit") ||
    hasEditorPermission(user, "documents", "canCreate") ||
    hasEditorPermission(user, "documents", "canEdit") ||
    hasEditorPermission(user, "forms", "canCreate") ||
    hasEditorPermission(user, "forms", "canEdit")
  );
}

export function evaluateMediaAccess(input: {
  user: AccessUser | null | undefined;
  asset: {
    entityType: string | null;
    entityId: string | null;
    uploadedById: string;
  };
  entity?: {
    status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
    targetGroups: AccessGroup[];
    moduleEnabled: boolean;
    moduleKey: string;
  } | null;
}): boolean {
  const { user, asset, entity } = input;
  if (!user || user.isActive !== true) {
    return false;
  }
  if (!asset.entityId) {
    if (user.role === "ADMIN") {
      return true;
    }
    const entityType = isMediaEntityType(asset.entityType) ? asset.entityType : undefined;
    return asset.uploadedById === user.id && canUserUploadMedia(user, entityType);
  }
  if (!entity || !isMediaEntityType(asset.entityType)) {
    return false;
  }
  if (
    canReadPublishedContent({
      user,
      targetGroups: entity.targetGroups,
      moduleEnabled: entity.moduleEnabled,
      status: entity.status,
      moduleKey: entity.moduleKey,
    })
  ) {
    return true;
  }
  return canPreviewContent({
    user,
    targetGroups: entity.targetGroups,
    moduleEnabled: entity.moduleEnabled,
    status: entity.status,
    moduleKey: entity.moduleKey,
  });
}

async function loadMediaEntityContext(entityType: MediaEntityType, entityId: string): Promise<{
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  targetGroups: AccessGroup[];
  moduleEnabled: boolean;
  moduleKey: string;
} | null> {
  if (entityType === "ARTICLE") {
    const [moduleEnabled, article, audiences] = await Promise.all([
      isModuleEnabled("news"),
      prisma.article.findFirst({ where: { id: entityId, deletedAt: null }, select: { status: true } }),
      loadAudienceMap("ARTICLE", [entityId]),
    ]);
    if (!article) {
      return null;
    }
    return {
      status: article.status,
      targetGroups: audiences.get(entityId) ?? [],
      moduleEnabled,
      moduleKey: "news",
    };
  }

  if (entityType === "PAGE") {
    const [page, audiences] = await Promise.all([
      prisma.page.findFirst({ where: { id: entityId, deletedAt: null }, select: { status: true } }),
      loadAudienceMap("PAGE", [entityId]),
    ]);
    if (!page) {
      return null;
    }
    return {
      status: page.status,
      targetGroups: audiences.get(entityId) ?? [],
      moduleEnabled: true,
      moduleKey: "pages",
    };
  }

  const [moduleEnabled, form, audiences] = await Promise.all([
    isModuleEnabled("documents"),
    prisma.formDefinition.findFirst({ where: { id: entityId, deletedAt: null }, select: { status: true } }),
    loadAudienceMap("FORM", [entityId]),
  ]);
  if (!form) {
    return null;
  }
  return {
    status: form.status,
    targetGroups: audiences.get(entityId) ?? [],
    moduleEnabled,
    moduleKey: "forms",
  };
}

export async function uploadMediaImage(input: {
  user: CurrentUser;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  entityType?: MediaEntityType;
  entityId?: string;
}): Promise<
  | {
      ok: true;
      asset: {
        id: string;
        url: string;
        fileName: string;
        mimeType: string;
        byteSize: number;
      };
    }
  | {
      ok: false;
      code: "FORBIDDEN" | "NOT_FOUND" | "MODULE_DISABLED" | "VALIDATION_ERROR";
      errors?: MediaValidationError[];
    }
> {
  if (!canUserUploadMedia(input.user, input.entityType)) {
    return { ok: false, code: "FORBIDDEN" };
  }

  const boundEntityType: MediaEntityType | null = input.entityType ?? null;
  let boundEntityId: string | null = null;

  if (input.entityId) {
    if (!boundEntityType || !isUuid(input.entityId)) {
      return { ok: false, code: "VALIDATION_ERROR", errors: [{ field: "entityId", issue: "invalid_entity" }] };
    }
    const entity = await loadMediaEntityContext(boundEntityType, input.entityId);
    if (!entity) {
      return { ok: false, code: "NOT_FOUND" };
    }
    if (!entity.moduleEnabled) {
      return { ok: false, code: "MODULE_DISABLED" };
    }
    if (!canPreviewContent({ user: input.user, ...entity })) {
      return { ok: false, code: "NOT_FOUND" };
    }
    boundEntityId = input.entityId;
  } else if (boundEntityType === "ARTICLE") {
    const enabled = await isModuleEnabled("news");
    if (!enabled) {
      return { ok: false, code: "MODULE_DISABLED" };
    }
  } else if (boundEntityType === "FORM") {
    const enabled = await isModuleEnabled("documents");
    if (!enabled) {
      return { ok: false, code: "MODULE_DISABLED" };
    }
  } else if (!boundEntityType) {
    const [newsEnabled, documentsEnabled] = await Promise.all([
      isModuleEnabled("news"),
      isModuleEnabled("documents"),
    ]);
    if (input.user.role === "ADMIN") {
      if (!newsEnabled && !documentsEnabled) {
        return { ok: false, code: "MODULE_DISABLED" };
      }
    } else {
      const hasEnabledPermission =
        (newsEnabled &&
          (hasEditorPermission(input.user, "news", "canCreate") ||
            hasEditorPermission(input.user, "news", "canEdit"))) ||
        (documentsEnabled &&
          (hasEditorPermission(input.user, "documents", "canCreate") ||
            hasEditorPermission(input.user, "documents", "canEdit") ||
            hasEditorPermission(input.user, "forms", "canCreate") ||
            hasEditorPermission(input.user, "forms", "canEdit"))) ||
        hasEditorPermission(input.user, "pages", "canCreate") ||
        hasEditorPermission(input.user, "pages", "canEdit");
      if (!hasEnabledPermission) {
        return { ok: false, code: "MODULE_DISABLED" };
      }
    }
  }

  const validation = validateMediaImage({
    originalName: input.fileName,
    mimeType: input.mimeType,
    bytes: input.bytes,
  });
  if (!validation.ok) {
    return { ok: false, code: "VALIDATION_ERROR", errors: validation.errors };
  }

  const storagePath = buildMediaStoragePath(validation.extension);
  const checksumSha256 = await saveMediaBytes(storagePath, input.bytes);
  const safeName = path.basename(input.fileName).slice(0, 180) || `obrazek${validation.extension}`;

  const created = await prisma.mediaAsset.create({
    data: {
      fileName: safeName,
      mimeType: validation.mimeType,
      byteSize: input.bytes.byteLength,
      storagePath,
      checksumSha256,
      entityType: boundEntityType,
      entityId: boundEntityId,
      uploadedById: input.user.id,
    },
  });

  await writeAuditLog({
    actorId: input.user.id,
    action: "MEDIA_UPLOAD",
    entityType: boundEntityType ?? "MEDIA",
    entityId: boundEntityId ?? created.id,
    payload: { mediaId: created.id, mimeType: created.mimeType, byteSize: created.byteSize },
  });

  return {
    ok: true,
    asset: {
      id: created.id,
      url: `/api/v1/media/${created.id}`,
      fileName: created.fileName,
      mimeType: created.mimeType,
      byteSize: created.byteSize,
    },
  };
}

export async function getAuthorizedMedia(input: {
  user: CurrentUser;
  id: string;
}): Promise<{ asset: { id: string; fileName: string; mimeType: string; byteSize: number }; bytes: Buffer } | null> {
  if (!isUuid(input.id)) {
    return null;
  }
  const asset = await prisma.mediaAsset.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!asset) {
    return null;
  }

  const entity =
    asset.entityId && isMediaEntityType(asset.entityType)
      ? await loadMediaEntityContext(asset.entityType, asset.entityId)
      : null;

  const allowed = evaluateMediaAccess({
    user: input.user,
    asset: {
      entityType: asset.entityType,
      entityId: asset.entityId,
      uploadedById: asset.uploadedById,
    },
    entity,
  });
  if (!allowed) {
    return null;
  }

  const bytes = await readMediaBytes(asset.storagePath);
  if (!bytes) {
    return null;
  }

  return {
    asset: {
      id: asset.id,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      byteSize: asset.byteSize,
    },
    bytes,
  };
}

export async function validateAndAttachMediaIds(input: {
  user: CurrentUser;
  entityType: MediaEntityType;
  entityId: string;
  mediaIds: string[];
}): Promise<{ ok: true } | { ok: false; issue: "invalid_media" | "forbidden_media" }> {
  const uniqueIds = [...new Set(input.mediaIds.map((id) => id.trim().toLowerCase()).filter(Boolean))];
  if (uniqueIds.length === 0) {
    return { ok: true };
  }
  if (!uniqueIds.every((id) => isUuid(id))) {
    return { ok: false, issue: "invalid_media" };
  }

  const assets = await prisma.mediaAsset.findMany({
    where: { id: { in: uniqueIds }, deletedAt: null },
  });
  const byId = new Map(assets.map((asset) => [asset.id.toLowerCase(), asset]));

  const toAttach: string[] = [];
  for (const mediaId of uniqueIds) {
    const asset = byId.get(mediaId);
    if (!asset) {
      return { ok: false, issue: "invalid_media" };
    }
    if (asset.entityId) {
      if (asset.entityType !== input.entityType || asset.entityId !== input.entityId) {
        return { ok: false, issue: "forbidden_media" };
      }
      continue;
    }
    if (input.user.role !== "ADMIN" && asset.uploadedById !== input.user.id) {
      return { ok: false, issue: "forbidden_media" };
    }
    toAttach.push(asset.id);
  }

  if (toAttach.length > 0) {
    await prisma.mediaAsset.updateMany({
      where: { id: { in: toAttach }, entityId: null },
      data: {
        entityType: input.entityType,
        entityId: input.entityId,
      },
    });
  }

  return { ok: true };
}

export async function validateAndAttachBodyMedia(input: {
  user: CurrentUser;
  entityType: MediaEntityType;
  entityId: string;
  body: BlockNoteBlock[];
}): Promise<{ ok: true } | { ok: false; issue: "invalid_media" | "forbidden_media" }> {
  return validateAndAttachMediaIds({
    user: input.user,
    entityType: input.entityType,
    entityId: input.entityId,
    mediaIds: extractMediaIdsFromBody(input.body),
  });
}
