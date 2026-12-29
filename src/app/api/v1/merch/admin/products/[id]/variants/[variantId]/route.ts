import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { deleteMerchVariant } from "@/features/merch/merch-admin";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string; variantId: string }> },
) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id, variantId } = await context.params;
  const result = await deleteMerchVariant({ actor: user, productId: id, variantId });
  if (!result.ok) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({
    data: {
      deleted: result.deleted,
      message: result.deleted ? "Varianta byla smazána." : result.message,
      variant: result.deleted ? null : result.variant,
    },
  });
}
