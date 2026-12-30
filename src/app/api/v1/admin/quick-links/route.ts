import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { canManageGlobalQuickLinks } from "@/lib/quick-link-access";
import { listGlobalQuickLinksAdmin } from "@/features/dashboard/quick-link-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("dashboard");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  if (!canManageGlobalQuickLinks(user)) {
    return apiError("FORBIDDEN");
  }
  const links = await listGlobalQuickLinksAdmin();
  return apiSuccess({ data: links }, { cacheControl: NO_STORE_CACHE });
}
