import path from "node:path";
import { prisma } from "@/lib/db";
import { loadAudienceMap } from "@/lib/audience";
import { canPreviewContent, canReadPublishedContent } from "@/lib/content-access";
import { isModuleEnabled, isPagesModuleEnabled } from "@/lib/modules";
import { hasEditorPermission, type AccessGroup, type AccessUser } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import {
  buildMediaStoragePath,
  deleteMediaFile,
  getMaxVideoUploadBytes,
  isAllowedVideoExtension,
  readMediaBytes,
  saveMediaBytes,
  saveMediaStreamToDisk,
  statMediaFile,
  validateMediaImage,
  validateVideoUploadHeader,
  type MediaValidationError,
} from "@/lib/media-uploads";
import { extensionOf } from "@/lib/uploads";
import { MAX_VIDEO_DURATION_SECONDS, probeVideoDurationSeconds } from "@/lib/video-probe";
import { extractMediaIdsFromBody, type BlockNoteBlock } from "@/lib/blocknote-content";
import type { CurrentUser } from "@/lib/current-user";
import { HOME_HERO_ENTITY_ID } from "@/lib/hero-config";
import { getSectionHeroByEntityId, type SectionHeroMeta } from "@/lib/section-hero-config";
import { isUuid } from "@/lib/uuid";

async function isSectionHeroActiveForUser(input: {
  section: SectionHeroMeta;
  assetId: string;
  user: CurrentUser;
}): Promise<boolean> {
  const enabled =
    input.section.key === "pages"
      ? await isPagesModuleEnabled()
      : input.section.moduleKey
        ? await isModuleEnabled(input.section.moduleKey)
        : true;
  if (!enabled) {
    return false;
  }
  const settings = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: { sectionHeroes: true },
  });
  const heroes =
    settings?.sectionHeroes && typeof settings.sectionHeroes === "object" && !Array.isArray(settings.sectionHeroes)
      ? (settings.sectionHeroes as Record<string, unknown>)
      : {};
  const entry = heroes[input.section.key];
  const activeMediaId =
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? (entry as Record<string, unknown>).mediaId
      : null;
  const isActiveHero = typeof activeMediaId === "string" && activeMediaId === input.assetId;
  if (!isActiveHero && input.user.role !== "ADMIN") {
    return false;
  }
  return true;
}

export type MediaEntityType = "ARTICLE" | "PAGE" | "FORM" | "DASHBOARD_WIDGET" | "POLL";

export function isMediaEntityType(value: unknown): value is MediaEntityType {
  return (
    value === "ARTICLE" ||
    value === "PAGE" ||
    value === "FORM" ||
    value === "DASHBOARD_WIDGET" ||
    value === "POLL"
  );
}

function moduleKeyForEntity(entityType: MediaEntityType): "news" | "pages" | "forms" | "dashboard" {
  if (entityType === "FORM") {
    return "forms";
  }
  if (entityType === "PAGE") {
    return "pages";
  }
  if (entityType === "DASHBOARD_WIDGET") {
    return "dashboard";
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
  if (entityType === "DASHBOARD_WIDGET") {
    return false;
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

  if (entityType === "POLL") {
    const [moduleEnabled, poll, audiences] = await Promise.all([
      isModuleEnabled("news"),
      prisma.poll.findFirst({ where: { id: entityId, deletedAt: null }, select: { status: true } }),
      loadAudienceMap("POLL", [entityId]),
    ]);
    if (!poll) {
      return null;
    }
    return {
      status: poll.status,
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

  if (entityType === "DASHBOARD_WIDGET") {
    if (entityId === HOME_HERO_ENTITY_ID) {
      const [moduleEnabled, settings] = await Promise.all([
        isModuleEnabled("dashboard"),
        prisma.siteSettings.findUnique({ where: { id: 1 }, select: { homeHeroMediaId: true } }),
      ]);
      return {
        status: settings?.homeHeroMediaId ? "PUBLISHED" : "DRAFT",
        targetGroups: [],
        moduleEnabled,
        moduleKey: "dashboard",
      };
    }
    const section = getSectionHeroByEntityId(entityId);
    if (!section) {
      return null;
    }
    const enabled =
      section.key === "pages"
        ? await isPagesModuleEnabled()
        : section.moduleKey
          ? await isModuleEnabled(section.moduleKey)
          : true;
    return {
      status: "PUBLISHED",
      targetGroups: [],
      moduleEnabled: enabled,
      moduleKey: section.moduleKey ?? "dashboard",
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
        kind: "IMAGE" | "VIDEO";
        durationSeconds: number | null;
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
    if (boundEntityType === "DASHBOARD_WIDGET") {
      if (input.user.role !== "ADMIN") {
        return { ok: false, code: "FORBIDDEN" };
      }
      if (input.entityId === HOME_HERO_ENTITY_ID) {
        const enabled = await isModuleEnabled("dashboard");
        if (!enabled) {
          return { ok: false, code: "MODULE_DISABLED" };
        }
        boundEntityId = null;
      } else {
        const section = getSectionHeroByEntityId(input.entityId);
        if (!section) {
          return { ok: false, code: "NOT_FOUND" };
        }
        const enabled =
          section.key === "pages"
            ? await isPagesModuleEnabled()
            : section.moduleKey
              ? await isModuleEnabled(section.moduleKey)
              : true;
        if (!enabled) {
          return { ok: false, code: "MODULE_DISABLED" };
        }
        boundEntityId = null;
      }
    } else {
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
    }
  } else if (boundEntityType === "DASHBOARD_WIDGET") {
    const enabled = await isModuleEnabled("dashboard");
    if (!enabled) {
      return { ok: false, code: "MODULE_DISABLED" };
    }
  } else if (boundEntityType === "ARTICLE" || boundEntityType === "POLL") {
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
      kind: created.kind,
      durationSeconds: created.durationSeconds,
    },
  };
}

export async function uploadMediaVideo(input: {
  user: CurrentUser;
  fileName: string;
  mimeType: string;
  declaredByteSize: number;
  stream: ReadableStream<Uint8Array>;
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
        kind: "VIDEO";
        durationSeconds: number;
      };
    }
  | {
      ok: false;
      code: "FORBIDDEN" | "NOT_FOUND" | "MODULE_DISABLED" | "VALIDATION_ERROR";
      errors?: MediaValidationError[];
    }
> {
  // Video zprávy jsou určené výhradně pro modul Aktuality (ARTICLE).
  const boundEntityType: MediaEntityType = input.entityType ?? "ARTICLE";
  if (boundEntityType !== "ARTICLE") {
    return { ok: false, code: "VALIDATION_ERROR", errors: [{ field: "entityType", issue: "invalid_entity_type" }] };
  }
  if (!canUserUploadMedia(input.user, "ARTICLE")) {
    return { ok: false, code: "FORBIDDEN" };
  }
  const newsEnabled = await isModuleEnabled("news");
  if (!newsEnabled) {
    return { ok: false, code: "MODULE_DISABLED" };
  }

  let boundEntityId: string | null = null;
  if (input.entityId) {
    if (!isUuid(input.entityId)) {
      return { ok: false, code: "VALIDATION_ERROR", errors: [{ field: "entityId", issue: "invalid_entity" }] };
    }
    const entity = await loadMediaEntityContext("ARTICLE", input.entityId);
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
  }

  const maxBytes = getMaxVideoUploadBytes();
  const extension = extensionOf(input.fileName);
  if (!isAllowedVideoExtension(extension)) {
    return { ok: false, code: "VALIDATION_ERROR", errors: [{ field: "file", issue: "unsupported_extension" }] };
  }
  if (input.declaredByteSize <= 0) {
    return { ok: false, code: "VALIDATION_ERROR", errors: [{ field: "file", issue: "empty_file" }] };
  }
  if (input.declaredByteSize > maxBytes) {
    return { ok: false, code: "VALIDATION_ERROR", errors: [{ field: "file", issue: "file_too_large" }] };
  }

  const storagePath = buildMediaStoragePath(extension);
  const streamed = await saveMediaStreamToDisk({
    storagePath,
    stream: input.stream,
    maxBytes,
  });
  if (!streamed.ok) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      errors: [{ field: "file", issue: streamed.issue }],
    };
  }

  const headerValidation = validateVideoUploadHeader({
    originalName: input.fileName,
    mimeType: input.mimeType,
    headerBytes: streamed.headerBytes,
    byteSize: streamed.byteSize,
    maxBytes,
  });
  if (!headerValidation.ok) {
    await deleteMediaFile(storagePath);
    return { ok: false, code: "VALIDATION_ERROR", errors: headerValidation.errors };
  }

  const durationSeconds = await probeVideoDurationSeconds(streamed.resolvedPath, headerValidation.mimeType);
  if (durationSeconds === null) {
    await deleteMediaFile(storagePath);
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      errors: [{ field: "file", issue: "video_duration_unreadable" }],
    };
  }
  if (durationSeconds > MAX_VIDEO_DURATION_SECONDS) {
    await deleteMediaFile(storagePath);
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      errors: [{ field: "file", issue: "video_too_long" }],
    };
  }

  const safeName = path.basename(input.fileName).slice(0, 180) || `video${headerValidation.extension}`;
  const created = await prisma.mediaAsset.create({
    data: {
      fileName: safeName,
      mimeType: headerValidation.mimeType,
      byteSize: streamed.byteSize,
      storagePath,
      checksumSha256: streamed.checksumSha256,
      kind: "VIDEO",
      durationSeconds,
      entityType: "ARTICLE",
      entityId: boundEntityId,
      uploadedById: input.user.id,
    },
  });

  await writeAuditLog({
    actorId: input.user.id,
    action: "MEDIA_UPLOAD",
    entityType: "ARTICLE",
    entityId: boundEntityId ?? created.id,
    payload: {
      mediaId: created.id,
      kind: "VIDEO",
      mimeType: created.mimeType,
      byteSize: created.byteSize,
      durationSeconds: Math.round(durationSeconds * 10) / 10,
    },
  });

  return {
    ok: true,
    asset: {
      id: created.id,
      url: `/api/v1/media/${created.id}`,
      fileName: created.fileName,
      mimeType: created.mimeType,
      byteSize: created.byteSize,
      kind: "VIDEO",
      durationSeconds,
    },
  };
}

export async function getAuthorizedMediaFile(input: {
  user: CurrentUser;
  id: string;
}): Promise<{
  asset: {
    id: string;
    fileName: string;
    mimeType: string;
    byteSize: number;
    kind: "IMAGE" | "VIDEO";
    durationSeconds: number | null;
  };
  resolvedPath: string;
  fileSize: number;
} | null> {
  if (!isUuid(input.id)) {
    return null;
  }
  const asset = await prisma.mediaAsset.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!asset) {
    return null;
  }

  const sectionHero =
    asset.entityType === "DASHBOARD_WIDGET" ? getSectionHeroByEntityId(asset.entityId) : null;

  if (asset.entityType === "DASHBOARD_WIDGET" && asset.entityId === HOME_HERO_ENTITY_ID) {
    const [dashboardEnabled, settings] = await Promise.all([
      isModuleEnabled("dashboard"),
      prisma.siteSettings.findUnique({ where: { id: 1 }, select: { homeHeroMediaId: true } }),
    ]);
    if (!dashboardEnabled) {
      return null;
    }
    const isActiveHero = settings?.homeHeroMediaId === asset.id;
    if (!isActiveHero && input.user.role !== "ADMIN") {
      return null;
    }
  } else if (sectionHero) {
    const allowed = await isSectionHeroActiveForUser({
      section: sectionHero,
      assetId: asset.id,
      user: input.user,
    });
    if (!allowed) {
      return null;
    }
  } else {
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
  }

  const fileInfo = await statMediaFile(asset.storagePath);
  if (!fileInfo) {
    return null;
  }

  return {
    asset: {
      id: asset.id,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      byteSize: asset.byteSize,
      kind: asset.kind,
      durationSeconds: asset.durationSeconds,
    },
    resolvedPath: fileInfo.resolvedPath,
    fileSize: fileInfo.size,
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

  const sectionHero =
    asset.entityType === "DASHBOARD_WIDGET" ? getSectionHeroByEntityId(asset.entityId) : null;

  if (asset.entityType === "DASHBOARD_WIDGET" && asset.entityId === HOME_HERO_ENTITY_ID) {
    const [dashboardEnabled, settings] = await Promise.all([
      isModuleEnabled("dashboard"),
      prisma.siteSettings.findUnique({ where: { id: 1 }, select: { homeHeroMediaId: true } }),
    ]);
    if (!dashboardEnabled) {
      return null;
    }
    const isActiveHero = settings?.homeHeroMediaId === asset.id;
    if (!isActiveHero && input.user.role !== "ADMIN") {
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

  if (sectionHero) {
    const allowed = await isSectionHeroActiveForUser({
      section: sectionHero,
      assetId: asset.id,
      user: input.user,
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
  expectedKind?: "IMAGE" | "VIDEO";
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
    if (input.expectedKind && asset.kind !== input.expectedKind) {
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
  coverVideoMediaId?: string | null;
}): Promise<{ ok: true } | { ok: false; issue: "invalid_media" | "forbidden_media" }> {
  const bodyResult = await validateAndAttachMediaIds({
    user: input.user,
    entityType: input.entityType,
    entityId: input.entityId,
    mediaIds: extractMediaIdsFromBody(input.body),
    expectedKind: "IMAGE",
  });
  if (!bodyResult.ok) {
    return bodyResult;
  }
  if (input.coverVideoMediaId) {
    return validateAndAttachMediaIds({
      user: input.user,
      entityType: input.entityType,
      entityId: input.entityId,
      mediaIds: [input.coverVideoMediaId],
      expectedKind: "VIDEO",
    });
  }
  return { ok: true };
}
