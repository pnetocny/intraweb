import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { revalidatePageSurfaces } from "@/lib/revalidate-portal";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { hasEditorPermission } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { getReaderPageBySlug, updatePage } from "@/features/pages/page-service";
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
  const { id } = await context.params;
  const page = await prisma.page.findFirst({
    where: isUuid(id) ? { OR: [{ id }, { slug: id }], deletedAt: null } : { slug: id, deletedAt: null },
  });
  if (!page) {
    return apiError("NOT_FOUND");
  }
  const visible = await getReaderPageBySlug(user, page.slug);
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
  const permission = requireEditorAction(user, "pages", "canEdit");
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
  if (body.status === "PUBLISHED" && user.role !== "ADMIN" && !hasEditorPermission(user, "pages", "canPublish")) {
    return apiError("FORBIDDEN");
  }
  const updated = await updatePage({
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
  revalidatePageSurfaces();
  return apiSuccess({ data: updated.page });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const permission = requireEditorAction(user, "pages", "canDelete");
  if (isErrorResponse(permission)) {
    return permission;
  }
  const { id } = await context.params;
  const deleted = await moveContentToTrash({ user, entityType: "PAGE", id });
  if (!deleted.ok) {
    return deleted.issue === "forbidden" ? apiError("FORBIDDEN") : apiError("NOT_FOUND");
  }
  revalidatePageSurfaces();
  return apiSuccess({ data: { id } });
}
