import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { saveMerchProductImage } from "@/features/merch/merch-admin";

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
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "file", issue: "required" }] });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const variantId = form.get("variantId");
  const saved = await saveMerchProductImage({
    actor: user,
    productId: id,
    variantId: typeof variantId === "string" && variantId ? variantId : undefined,
    fileName: file.name,
    mimeType: file.type,
    bytes,
  });
  if (!saved.ok) {
    return saved.issue === "not_found" ? apiError("NOT_FOUND") : apiError("VALIDATION_ERROR");
  }
  return apiSuccess({ data: { stored: true } });
}
