import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { canManageMerchCredits, listCreditBalances } from "@/features/merch/merch-credits";

export async function GET(req: Request) {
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
  const url = new URL(req.url);
  const includeInactive = url.searchParams.get("includeInactive") === "1";
  const rows = await listCreditBalances({ includeInactive });
  return apiSuccess({ data: rows }, { cacheControl: NO_STORE_CACHE });
}
