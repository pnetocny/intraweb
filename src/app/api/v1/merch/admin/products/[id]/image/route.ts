import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { getMaxUploadBytes } from "@/lib/uploads";
import { saveMerchProductImage } from "@/features/merch/merch-admin";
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
    return apiError("VALIDATION_ERROR", { details: [{ field: "file", issue: "required" }] });
  }
  if (file.size > getMaxUploadBytes()) {
    return apiError("VALIDATION_ERROR", {
      message: "Obrázek překračuje maximální povolenou velikost.",
      details: [{ field: "file", issue: "file_too_large" }],
    });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const variantId = form.get("variantId");
  const altText = form.get("altText");
  const saved = await saveMerchProductImage({
    actor: user,
    productId: id,
    variantId: typeof variantId === "string" && variantId ? variantId : undefined,
    fileName: file.name,
    mimeType: file.type,
    bytes,
    altText: typeof altText === "string" ? altText : undefined,
  });
  if (!saved.ok) {
    if (saved.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    if (saved.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    return apiError("VALIDATION_ERROR", {
      message: "Povolené jsou pouze obrázky JPEG, PNG nebo WebP s odpovídajícím obsahem.",
      details: [{ field: "file", issue: saved.issue }],
    });
  }
  revalidateMerchSurfaces();
  return apiSuccess({ data: { stored: true, image: "image" in saved ? saved.image : undefined } }, { cacheControl: NO_STORE_CACHE });
}
