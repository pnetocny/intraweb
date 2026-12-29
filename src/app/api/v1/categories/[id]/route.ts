import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { canManageCategories } from "@/lib/permissions";
import { deleteCategory, updateCategory } from "@/features/taxonomy/category-service";
import { isUuid } from "@/lib/uuid";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (!canManageCategories(user)) {
    return apiError("FORBIDDEN");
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
  const updated = await updateCategory({
    user,
    id,
    name: body.name,
    description: body.description,
    colorToken: body.colorToken,
    sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : undefined,
    isActive: body.isActive,
  });
  if (!updated.ok) {
    if (updated.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    if (updated.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    return apiError("VALIDATION_ERROR", { details: [{ field: "name", issue: updated.issue }] });
  }
  return apiSuccess({ data: updated.category });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (!canManageCategories(user)) {
    return apiError("FORBIDDEN");
  }
  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError("NOT_FOUND");
  }
  let moveToCategoryId: unknown;
  try {
    const body: unknown = await req.json();
    if (isRecord(body)) {
      moveToCategoryId = body.moveToCategoryId;
    }
  } catch {
    moveToCategoryId = undefined;
  }
  const deleted = await deleteCategory({ user, id, moveToCategoryId });
  if (!deleted.ok) {
    if (deleted.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    if (deleted.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    if (deleted.issue === "move_required") {
      return apiError("VALIDATION_ERROR", {
        message: "Kategorie má navázaný obsah. Před smazáním přesuňte aktuality a dokumenty do jiné kategorie.",
        details: [{ field: "moveToCategoryId", issue: "move_required" }],
      });
    }
    return apiError("VALIDATION_ERROR", { details: [{ field: "moveToCategoryId", issue: deleted.issue }] });
  }
  return apiSuccess({ data: { id, deleted: true } });
}
