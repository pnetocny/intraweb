import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { hasEditorPermission } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { getManagedForm, getReaderFormBySlug, updateForm } from "@/features/forms/form-service";
import { moveContentToTrash } from "@/features/admin/trash-service";
import { isUuid } from "@/lib/uuid";
import { revalidateManageSurfaces } from "@/lib/revalidate-portal";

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
  const url = new URL(req.url);
  if (url.searchParams.get("view") === "adminPreview") {
    const managed = await getManagedForm(user, form.id);
    if (!managed) {
      return apiError("NOT_FOUND");
    }
    return apiSuccess({ data: managed }, { cacheControl: NO_STORE_CACHE });
  }
  const visible = await getReaderFormBySlug(user, form.slug);
  if (!visible) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: visible }, { cacheControl: NO_STORE_CACHE });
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
  const permission = requireEditorAction(user, "forms", "canEdit");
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
    !hasEditorPermission(user, "forms", "canPublish")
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
    workflowConfig: body.workflowConfig,
  });
  if (!updated.ok) {
    return updated.issue === "not_found" ? apiError("NOT_FOUND") : apiError("VALIDATION_ERROR");
  }
  revalidateManageSurfaces();
  return apiSuccess({ data: updated.form }, { cacheControl: NO_STORE_CACHE });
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
  const permission = requireEditorAction(user, "forms", "canDelete");
  if (isErrorResponse(permission)) {
    return permission;
  }
  const { id } = await context.params;
  const deleted = await moveContentToTrash({ user, entityType: "FORM", id });
  if (!deleted.ok) {
    return deleted.issue === "forbidden" ? apiError("FORBIDDEN") : apiError("NOT_FOUND");
  }
  return apiSuccess({ data: { id } }, { cacheControl: NO_STORE_CACHE });
}
