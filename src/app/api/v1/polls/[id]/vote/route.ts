import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { castPollVote } from "@/features/polls/poll-service";
import { revalidatePollSurfaces } from "@/lib/revalidate-portal";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const { id } = await context.params;
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR", { message: "Vyberte alespoň jednu možnost." });
  }

  const optionIds =
    Array.isArray(body.optionIds)
      ? body.optionIds
      : typeof body.optionId === "string"
        ? [body.optionId]
        : null;

  const result = await castPollVote({
    user,
    pollId: id,
    optionIds,
  });

  if (!result.ok) {
    return apiError(result.code, { message: result.message });
  }

  revalidatePollSurfaces();
  return apiSuccess({ data: result.poll }, { cacheControl: NO_STORE_CACHE });
}
