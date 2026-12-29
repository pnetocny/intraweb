import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";
import { listMandatoryReadSummaries, loadMandatoryReadDetail } from "@/features/admin/read-receipt-report";
import { isUuid } from "@/lib/uuid";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const admin = requireAdmin(user);
  if (isErrorResponse(admin)) {
    return admin;
  }

  const url = new URL(req.url);
  const articleId = url.searchParams.get("articleId");
  if (articleId) {
    if (!isUuid(articleId)) {
      return apiError("NOT_FOUND");
    }
    const detail = await loadMandatoryReadDetail(user, articleId);
    if (!detail.ok) {
      return apiError(detail.code);
    }
    return apiSuccess({ data: detail.data });
  }

  const list = await listMandatoryReadSummaries(user);
  if (!list.ok) {
    return apiError(list.code);
  }
  return apiSuccess({ data: list.data });
}
