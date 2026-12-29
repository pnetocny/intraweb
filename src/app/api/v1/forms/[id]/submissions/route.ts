import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { loadFormResults } from "@/features/forms/form-results";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  const result = await loadFormResults(user, id);
  if (!result.ok) {
    return result.issue === "forbidden" ? apiError("FORBIDDEN") : apiError("NOT_FOUND");
  }
  return apiSuccess({
    data: {
      summary: result.summary,
      submissions: result.submissions,
      fields: result.fields,
      anonymous: result.workflow.isAnonymous,
    },
  });
}
