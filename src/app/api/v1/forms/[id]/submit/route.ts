import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { prisma } from "@/lib/db";
import { submitForm } from "@/features/forms/form-service";
import { isUuid } from "@/lib/uuid";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  const form = await prisma.formDefinition.findFirst({
    where: isUuid(id) ? { OR: [{ id }, { slug: id }], deletedAt: null } : { slug: id, deletedAt: null },
  });
  if (!form) {
    return apiError("NOT_FOUND");
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || !isRecord(body.payload)) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "payload", issue: "required" }] });
  }
  const result = await submitForm({
    user,
    slug: form.slug,
    payload: body.payload,
  });
  if (!result.ok) {
    if (result.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    if (result.issue === "already_submitted") {
      return apiError("CONFLICT", {
        details: [{ field: "payload", issue: "already_submitted" }],
        message: "Tento formulář jste už odeslali.",
      });
    }
    return apiError("VALIDATION_ERROR", {
      details: [{ field: result.field ?? "payload", issue: result.issue }],
    });
  }
  return apiSuccess(
    { data: { ...result.submission, confirmationMessage: result.confirmationMessage } },
    { status: 201 },
  );
}
