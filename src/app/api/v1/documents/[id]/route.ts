import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { hasEditorPermission } from "@/lib/permissions";
import { softDeleteDocument, updateDocument } from "@/features/documents/document-service";

function stringArray(value: unknown): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const permission = requireEditorAction(user, "documents", "canEdit");
  if (isErrorResponse(permission)) {
    return permission;
  }

  const { id } = await context.params;
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  if (body.status === "PUBLISHED") {
    if (user.role !== "ADMIN" && !hasEditorPermission(user, "documents", "canPublish")) {
      return apiError("FORBIDDEN");
    }
  }

  const updated = await updateDocument({
    user,
    id,
    title: typeof body.title === "string" ? body.title : undefined,
    description: typeof body.description === "string" ? body.description : undefined,
    status: body.status === "DRAFT" || body.status === "PUBLISHED" || body.status === "ARCHIVED" ? body.status : undefined,
    groupIds: stringArray(body.groupIds),
  });
  if (!updated.ok) {
    return apiError("NOT_FOUND");
  }
  const { storagePath: _storagePath, ...publicDocument } = updated.document;
  void _storagePath;
  return apiSuccess({ data: publicDocument });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const permission = requireEditorAction(user, "documents", "canDelete");
  if (isErrorResponse(permission)) {
    return permission;
  }
  const { id } = await context.params;
  const deleted = await softDeleteDocument(user, id);
  if (!deleted) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: { id } });
}
