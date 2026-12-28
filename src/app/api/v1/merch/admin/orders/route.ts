import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { canManageMerchOrders, listManagedMerchOrders } from "@/features/merch/merch-orders";
import { canViewMerchAdmin } from "@/features/merch/merch-admin";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  if (!canViewMerchAdmin(user) && !canManageMerchOrders(user)) {
    return apiError("FORBIDDEN");
  }
  return apiSuccess({ data: await listManagedMerchOrders() });
}
