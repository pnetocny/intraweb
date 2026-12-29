import { apiError, apiSuccess } from "@/lib/api-error";
import { revalidateTagSurfaces } from "@/lib/revalidate-portal";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";
import { deleteGlobalTag, renameGlobalTag } from "@/lib/tag-store";
import { canManageGlobalTags } from "@/lib/tags";
import { isUuid } from "@/lib/uuid";

async function requireTagAdmin(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (!canManageGlobalTags(user.role)) {
    return apiError("FORBIDDEN");
  }
  const admin = requireAdmin(user);
  if (isErrorResponse(admin)) {
    return admin;
  }
  return user;
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireTagAdmin(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError("NOT_FOUND");
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || typeof body.name !== "string") {
    return apiError("VALIDATION_ERROR", { details: [{ field: "name", issue: "required" }] });
  }
  const result = await renameGlobalTag({ tagId: id, name: body.name, actorId: user.id });
  if (!result.ok) {
    if (result.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    if (result.issue === "duplicate_slug") {
      return apiError("CONFLICT", {
        message: "Štítek se stejným slugem už existuje.",
        details: [{ field: "name", issue: "duplicate_slug" }],
      });
    }
    return apiError("VALIDATION_ERROR", { details: [{ field: "name", issue: result.issue }] });
  }
  revalidateTagSurfaces();
  return apiSuccess({ data: result.tag });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireTagAdmin(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError("NOT_FOUND");
  }
  const result = await deleteGlobalTag({ tagId: id, actorId: user.id });
  if (!result.ok) {
    return apiError("NOT_FOUND");
  }
  revalidateTagSurfaces();
  return apiSuccess({
    data: {
      deleted: true,
      articleCount: result.articleCount,
      documentCount: result.documentCount,
    },
  });
}
