import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { createForm, listManagedForms, listReaderForms } from "@/features/forms/form-service";

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const url = new URL(req.url);
  if (url.searchParams.get("view") === "adminPreview") {
    const permission = requireEditorAction(user, "forms", "canView");
    if (isErrorResponse(permission)) {
      return permission;
    }
    return apiSuccess({ data: await listManagedForms(user) }, { cacheControl: NO_STORE_CACHE });
  }
  return apiSuccess({ data: await listReaderForms(user) }, { cacheControl: NO_STORE_CACHE });
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const permission = requireEditorAction(user, "forms", "canCreate");
  if (isErrorResponse(permission)) {
    return permission;
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || typeof body.title !== "string") {
    return apiError("VALIDATION_ERROR", { details: [{ field: "title", issue: "required" }] });
  }
  const created = await createForm({
    user,
    title: body.title,
    body: body.body,
    groupIds: stringArray(body.groupIds),
    workflowConfig: body.workflowConfig,
  });
  if (!created.ok) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "body", issue: created.issue }] });
  }
  return apiSuccess({ data: created.form }, { status: 201, cacheControl: NO_STORE_CACHE });
}
