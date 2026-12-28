import { apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { listReaderMerchProducts } from "@/features/merch/merch-catalog";
import { canViewMerchAdmin, listManagedMerchProducts } from "@/features/merch/merch-admin";
import { apiError } from "@/lib/api-error";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const url = new URL(req.url);
  if (url.searchParams.get("view") === "adminPreview") {
    if (!canViewMerchAdmin(user)) {
      return apiError("FORBIDDEN");
    }
    return apiSuccess({ data: await listManagedMerchProducts() });
  }
  return apiSuccess({ data: await listReaderMerchProducts(user) });
}
