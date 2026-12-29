import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { hasEditorPermission } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { getReaderFormBySlug, updateForm } from "@/features/forms/form-service";
import { moveContentToTrash } from "@/features/admin/trash-service";
import { isUuid } from "@/lib/uuid";

function stringArray(value: unknown): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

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
  const form = await prisma.formDefinition.findFirst({
    where: isUuid(id) ? { OR: [{ id }, { slug: id }], deletedAt: null } : { slug: id, deletedAt: null },
  });
  if (!form) {
    return apiError("NOT_FOUND");
  }
  const visible = await getReaderFormBySlug(user, form.slug);
  if (!visible) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: visible });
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
  if (
    body.status === "PUBLISHED" &&
    user.role !== "ADMIN" &&
    !hasEditorPermission(user, "documents", "canPublish")
  ) {
    return apiError("FORBIDDEN");
  }
  const updated = await updateForm({
    user,
    id,
    title: typeof body.title === "string" ? body.title : undefined,
    body: body.body,
    groupIds: stringArray(body.groupIds),
    status: body.status === "DRAFT" || body.status === "PUBLISHED" || body.status === "ARCHIVED" ? body.status : undefined,
  });
  if (!updated.ok) {
    return updated.issue === "not_found" ? apiError("NOT_FOUND") : apiError("VALIDATION_ERROR");
  }
  return apiSuccess({ data: updated.form });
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
  const deleted = await moveContentToTrash({ user, entityType: "FORM", id });
  if (!deleted.ok) {
    return deleted.issue === "forbidden" ? apiError("FORBIDDEN") : apiError("NOT_FOUND");
  }
  return apiSuccess({ data: { id } });
}
