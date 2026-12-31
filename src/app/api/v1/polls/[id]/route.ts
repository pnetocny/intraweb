import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { getManagedPoll, getReaderPollById, softDeletePoll, updatePoll } from "@/features/polls/poll-service";
import { revalidatePollSurfaces } from "@/lib/revalidate-portal";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const { id } = await context.params;
  const url = new URL(req.url);
  if (url.searchParams.get("view") === "adminPreview") {
    const permission = requireEditorAction(user, "news", "canView");
    if (isErrorResponse(permission)) {
      return permission;
    }
    const poll = await getManagedPoll(user, id);
    if (!poll) {
      return apiError("NOT_FOUND");
    }
    return apiSuccess({ data: poll }, { cacheControl: NO_STORE_CACHE });
  }

  const poll = await getReaderPollById(user, id);
  if (!poll) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: poll }, { cacheControl: NO_STORE_CACHE });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const permission = requireEditorAction(user, "news", "canEdit");
  if (isErrorResponse(permission)) {
    return permission;
  }

  const { id } = await context.params;
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }

  const updated = await updatePoll({ user, id, raw: body });
  if (!updated.ok) {
    if (updated.code === "NOT_FOUND") {
      return apiError("NOT_FOUND");
    }
    if (updated.code === "FORBIDDEN") {
      return apiError("FORBIDDEN");
    }
    return apiError("VALIDATION_ERROR", {
      message: updated.message,
      details: updated.field ? [{ field: updated.field, issue: "invalid" }] : [],
    });
  }

  revalidatePollSurfaces();
  return apiSuccess({ data: updated.poll }, { cacheControl: NO_STORE_CACHE });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const permission = requireEditorAction(user, "news", "canDelete");
  if (isErrorResponse(permission)) {
    return permission;
  }

  const { id } = await context.params;
  const deleted = await softDeletePoll(user, id);
  if (!deleted) {
    return apiError("NOT_FOUND");
  }
  revalidatePollSurfaces();
  return apiSuccess({ data: { id } }, { cacheControl: NO_STORE_CACHE });
}
