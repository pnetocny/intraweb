import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { deleteMerchVariant } from "@/features/merch/merch-admin";
import { revalidateMerchSurfaces } from "@/lib/revalidate-portal";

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
    return apiError(result.issue === "forbidden" ? "FORBIDDEN" : "NOT_FOUND");
  }
  revalidateMerchSurfaces();
  return apiSuccess(
    {
      data: {
        deleted: result.deleted,
        message: result.deleted ? "Varianta byla smazána." : result.message,
        variant: result.deleted ? null : result.variant,
      },
    },
    { cacheControl: NO_STORE_CACHE },
  );
}
