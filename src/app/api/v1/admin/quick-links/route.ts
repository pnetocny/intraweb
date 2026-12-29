import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { listGlobalQuickLinksAdmin } from "@/features/dashboard/quick-link-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  const links = await listGlobalQuickLinksAdmin();
  return apiSuccess({ data: links });
}
