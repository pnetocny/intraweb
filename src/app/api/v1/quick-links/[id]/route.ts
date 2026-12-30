import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isUuid } from "@/lib/uuid";
import { writeAuditLog } from "@/lib/audit";
import { revalidateQuickLinksSurfaces } from "@/lib/revalidate-portal";
import { deleteQuickLink, updateQuickLink } from "@/features/dashboard/quick-link-service";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("dashboard");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError("NOT_FOUND");
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  const updated = await updateQuickLink(user, id, body);
  if (!updated.ok) {
    if (updated.code === "NOT_FOUND") {
      return apiError("NOT_FOUND");
    }
    if (updated.code === "FORBIDDEN") {
      return apiError("FORBIDDEN");
    }
    return apiError("VALIDATION_ERROR", {
      details: updated.field ? [{ field: updated.field, issue: updated.issue ?? "invalid" }] : [],
    });
  }
  await writeAuditLog({
    actorId: user.id,
    action: "QUICK_LINK_UPDATE",
    entityType: "QuickLink",
    entityId: updated.link.id,
    payload: { scope: updated.link.scope, title: updated.link.title, url: updated.link.url },
  });
  revalidateQuickLinksSurfaces();
  return apiSuccess({ data: updated.link }, { cacheControl: NO_STORE_CACHE });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("dashboard");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError("NOT_FOUND");
  }
  const deleted = await deleteQuickLink(user, id);
  if (!deleted.ok) {
    return apiError(deleted.code === "FORBIDDEN" ? "FORBIDDEN" : "NOT_FOUND");
  }
  await writeAuditLog({
    actorId: user.id,
    action: "QUICK_LINK_DELETE",
    entityType: "QuickLink",
    entityId: id,
    payload: { scope: deleted.scope, title: deleted.title },
  });
  revalidateQuickLinksSurfaces();
  return apiSuccess({ data: { id } }, { cacheControl: NO_STORE_CACHE });
}
