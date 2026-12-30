import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { deleteMerchProductImage, updateMerchProductImageAlt } from "@/features/merch/merch-admin";
import { revalidateMerchSurfaces } from "@/lib/revalidate-portal";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string; imageId: string }> },
) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id, imageId } = await context.params;
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || (body.altText !== null && typeof body.altText !== "string")) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "altText", issue: "invalid" }] });
  }
  const updated = await updateMerchProductImageAlt({
    actor: user,
    productId: id,
    imageId,
    altText: body.altText,
  });
  if (!updated.ok) {
    return apiError(updated.issue === "forbidden" ? "FORBIDDEN" : "NOT_FOUND");
  }
  revalidateMerchSurfaces();
  return apiSuccess({ data: updated.image }, { cacheControl: NO_STORE_CACHE });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string; imageId: string }> },
) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id, imageId } = await context.params;
  const deleted = await deleteMerchProductImage({
    actor: user,
    productId: id,
    imageId,
  });
  if (!deleted.ok) {
    return apiError(deleted.issue === "forbidden" ? "FORBIDDEN" : "NOT_FOUND");
  }
  revalidateMerchSurfaces();
  return apiSuccess({ data: { deleted: true } }, { cacheControl: NO_STORE_CACHE });
}
