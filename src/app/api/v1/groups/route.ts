import { apiSuccess } from "@/lib/api-error";
import { listActiveGroups } from "@/lib/audience";
import { isErrorResponse, requireUser } from "@/lib/require-user";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  return apiSuccess({ data: await listActiveGroups() });
}
