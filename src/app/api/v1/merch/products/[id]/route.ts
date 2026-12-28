import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { getReaderMerchProductById, getReaderMerchProductBySlug } from "@/features/merch/merch-catalog";
import { isUuid } from "@/lib/uuid";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  const product = isUuid(id)
    ? await getReaderMerchProductById(user, id)
    : await getReaderMerchProductBySlug(user, id);
  if (!product) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: product });
}
