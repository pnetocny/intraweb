import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { updateFormSubmissionWorkflow } from "@/features/forms/form-results";
import { FORM_WORKFLOW_STATUSES, type FormWorkflowStatus } from "@/features/forms/form-schema";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string; submissionId: string }> },
) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id, submissionId } = await context.params;
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  const workflowStatus =
    typeof body.workflowStatus === "string" &&
    FORM_WORKFLOW_STATUSES.includes(body.workflowStatus as FormWorkflowStatus)
      ? (body.workflowStatus as FormWorkflowStatus)
      : undefined;
  const assignedToId =
    body.assignedToId === null ? null : typeof body.assignedToId === "string" ? body.assignedToId : undefined;
  const internalNote =
    body.internalNote === null ? null : typeof body.internalNote === "string" ? body.internalNote : undefined;
  const updated = await updateFormSubmissionWorkflow({
    user,
    formId: id,
    submissionId,
    workflowStatus,
    assignedToId,
    internalNote,
  });
  if (!updated.ok) {
    if (updated.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    if (updated.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    return apiError("VALIDATION_ERROR", { details: [{ field: "workflow", issue: updated.issue }] });
  }
  return apiSuccess({
    data: {
      id: updated.submission.id,
      workflowStatus: updated.submission.workflowStatus,
      assignedToId: updated.submission.assignedToId,
      internalNote: updated.submission.internalNote,
    },
  });
}
