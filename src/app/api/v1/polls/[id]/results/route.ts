import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { getManagedPollResults } from "@/features/polls/poll-service";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const { id } = await context.params;
  const result = await getManagedPollResults(user, id);
  if (!result.ok) {
    return apiError(result.code);
  }
  return apiSuccess({ data: result.results }, { cacheControl: NO_STORE_CACHE });
}
