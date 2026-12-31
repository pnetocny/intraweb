import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { isUuid } from "@/lib/uuid";
import { canManageMerchCredits, getUserCreditHistory } from "@/features/merch/merch-credits";

export async function GET(
  req: Request,
  context: { params: Promise<{ userId: string }> },
) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  if (!canManageMerchCredits(user)) {
    return apiError("FORBIDDEN");
  }
  const { userId } = await context.params;
  if (!isUuid(userId)) {
    return apiError("NOT_FOUND");
  }
  const history = await getUserCreditHistory(userId);
  if (!history) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: history }, { cacheControl: NO_STORE_CACHE });
}
