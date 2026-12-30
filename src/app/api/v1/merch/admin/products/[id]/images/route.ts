import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { getMaxUploadBytes } from "@/lib/uploads";
import { addMerchProductImage, reorderMerchProductImages } from "@/features/merch/merch-admin";
import { revalidateMerchSurfaces } from "@/lib/revalidate-portal";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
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
  if (file.size > getMaxUploadBytes()) {
    return apiError("VALIDATION_ERROR", {
      message: "Obrázek překračuje maximální povolenou velikost.",
      details: [{ field: "file", issue: "file_too_large" }],
    });
  }

  const altTextRaw = form.get("altText");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const added = await addMerchProductImage({
    actor: user,
    productId: id,
    fileName: file.name,
    mimeType: file.type,
    bytes,
    altText: typeof altTextRaw === "string" ? altTextRaw : undefined,
  });

  if (!added.ok) {
    if (added.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    if (added.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    return apiError("VALIDATION_ERROR", {
      message: "Povolené jsou pouze obrázky JPEG, PNG nebo WebP s odpovídajícím obsahem.",
      details: [{ field: "file", issue: added.issue }],
    });
  }

  revalidateMerchSurfaces();
  return apiSuccess({ data: added.image }, { status: 201, cacheControl: NO_STORE_CACHE });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }

  const imageIds = Array.isArray(body.imageIds)
    ? body.imageIds.filter((item): item is string => typeof item === "string")
    : undefined;
  const primaryImageId = typeof body.primaryImageId === "string" ? body.primaryImageId : undefined;

  const reordered = await reorderMerchProductImages({
    actor: user,
    productId: id,
    imageIds,
    primaryImageId,
  });

  if (!reordered.ok) {
    if (reordered.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    if (reordered.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    return apiError("VALIDATION_ERROR", {
      message: "Neplatné pořadí obrázků.",
      details: [{ field: "imageIds", issue: reordered.issue }],
    });
  }

  revalidateMerchSurfaces();
  return apiSuccess({ data: reordered.images }, { cacheControl: NO_STORE_CACHE });
}
