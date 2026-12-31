import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import {
  isMediaEntityType,
  uploadMediaImage,
  uploadMediaVideo,
  type MediaEntityType,
} from "@/features/media/media-service";
import {
  getMaxMediaUploadBytes,
  getMaxVideoUploadMb,
  isAllowedVideoExtension,
} from "@/lib/media-uploads";
import { extensionOf } from "@/lib/uploads";

function isVideoUploadRequest(file: File, rawKind: FormDataEntryValue | null): boolean {
  if (typeof rawKind === "string" && rawKind.trim().toUpperCase() === "VIDEO") {
    return true;
  }
  const ext = extensionOf(file.name);
  if (isAllowedVideoExtension(ext)) {
    return true;
  }
  const mime = file.type.trim().toLowerCase();
  return mime === "video/mp4" || mime === "video/webm";
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError("VALIDATION_ERROR", {
      message: "Neplatný požadavek pro nahrání média.",
      details: [{ field: "file", issue: "invalid_form_data" }],
    });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return apiError("VALIDATION_ERROR", {
      message: "Vyberte obrázek (JPEG, PNG, WebP) nebo video (MP4, WebM).",
      details: [{ field: "file", issue: "required" }],
    });
  }

  const rawEntityType = form.get("entityType");
  const rawEntityId = form.get("entityId");
  let entityType: MediaEntityType | undefined;
  if (typeof rawEntityType === "string" && rawEntityType.trim()) {
    if (!isMediaEntityType(rawEntityType)) {
      return apiError("VALIDATION_ERROR", {
        message: "Neplatný typ entity pro nahrání média.",
        details: [{ field: "entityType", issue: "invalid_entity_type" }],
      });
    }
    entityType = rawEntityType;
  }
  const entityId = typeof rawEntityId === "string" && rawEntityId.trim() ? rawEntityId.trim() : undefined;

  if (isVideoUploadRequest(file, form.get("kind"))) {
    const result = await uploadMediaVideo({
      user,
      fileName: file.name,
      mimeType: file.type,
      declaredByteSize: file.size,
      stream: file.stream(),
      entityType,
      entityId,
    });
    if (!result.ok) {
      if (result.code === "FORBIDDEN") {
        return apiError("FORBIDDEN");
      }
      if (result.code === "MODULE_DISABLED") {
        return apiError("MODULE_DISABLED");
      }
      if (result.code === "NOT_FOUND") {
        return apiError("NOT_FOUND");
      }
      const firstIssue = result.errors?.[0]?.issue;
      const message =
        firstIssue === "video_too_long"
          ? "Video nesmí být delší než 60 sekund."
          : firstIssue === "video_duration_unreadable"
            ? "Nepodařilo se ověřit délku videa — nahrajte standardní MP4 (H.264) nebo WebM."
            : firstIssue === "file_too_large"
              ? `Video překračuje maximální povolenou velikost (${getMaxVideoUploadMb()} MB).`
              : firstIssue === "unsupported_extension" ||
                  firstIssue === "unsupported_mime" ||
                  firstIssue === "content_mismatch"
                ? "Povolené jsou pouze videa MP4 nebo WebM s odpovídajícím obsahem."
                : "Video se nepodařilo ověřit.";
      return apiError("VALIDATION_ERROR", { message, details: result.errors ?? [] });
    }
    return apiSuccess({ data: result.asset }, { status: 201, cacheControl: NO_STORE_CACHE });
  }

  // Kontrola velikosti před načtením obrázku do paměti
  if (file.size > getMaxMediaUploadBytes()) {
    return apiError("VALIDATION_ERROR", {
      message: "Obrázek překračuje maximální povolenou velikost.",
      details: [{ field: "file", issue: "file_too_large" }],
    });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await uploadMediaImage({
    user,
    fileName: file.name,
    mimeType: file.type,
    bytes,
    entityType,
    entityId,
  });

  if (!result.ok) {
    if (result.code === "FORBIDDEN") {
      return apiError("FORBIDDEN");
    }
    if (result.code === "MODULE_DISABLED") {
      return apiError("MODULE_DISABLED");
    }
    if (result.code === "NOT_FOUND") {
      return apiError("NOT_FOUND");
    }
    const firstIssue = result.errors?.[0]?.issue;
    const message =
      firstIssue === "file_too_large"
        ? "Obrázek překračuje maximální povolenou velikost."
        : firstIssue === "unsupported_extension" || firstIssue === "unsupported_mime" || firstIssue === "content_mismatch"
          ? "Povolené jsou pouze obrázky JPEG, PNG nebo WebP s odpovídajícím obsahem."
          : "Obrázek se nepodařilo ověřit.";
    return apiError("VALIDATION_ERROR", { message, details: result.errors ?? [] });
  }

  return apiSuccess({ data: result.asset }, { status: 201 });
}
