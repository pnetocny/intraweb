import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { isMediaEntityType, uploadMediaImage } from "@/features/media/media-service";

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
      message: "Neplatný požadavek pro nahrání obrázku.",
      details: [{ field: "file", issue: "invalid_form_data" }],
    });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return apiError("VALIDATION_ERROR", {
      message: "Vyberte obrázek ve formátu JPEG, PNG nebo WebP.",
      details: [{ field: "file", issue: "required" }],
    });
  }

  const rawEntityType = form.get("entityType");
  const rawEntityId = form.get("entityId");
  const entityType = typeof rawEntityType === "string" && isMediaEntityType(rawEntityType) ? rawEntityType : undefined;
  const entityId = typeof rawEntityId === "string" && rawEntityId.trim() ? rawEntityId.trim() : undefined;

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
