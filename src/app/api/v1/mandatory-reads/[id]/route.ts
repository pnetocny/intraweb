import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { loadMandatoryReadDetail } from "@/features/admin/read-receipt-report";
import { isUuid } from "@/lib/uuid";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError("NOT_FOUND");
  }

  const result = await loadMandatoryReadDetail(user, id);
  if (!result.ok) {
    return apiError(result.code);
  }
  return apiSuccess({ data: result.data });
}
