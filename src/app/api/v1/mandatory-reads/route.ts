import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { listMandatoryReadSummaries } from "@/features/admin/read-receipt-report";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const result = await listMandatoryReadSummaries(user);
  if (!result.ok) {
    return apiError(result.code);
  }
  return apiSuccess({ data: result.data });
}
