import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { revalidatePageSurfaces } from "@/lib/revalidate-portal";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { movePageSortOrder } from "@/features/pages/page-service";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const permission = requireEditorAction(user, "pages", "canEdit");
  if (isErrorResponse(permission)) {
    return permission;
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || typeof body.id !== "string" || (body.direction !== "up" && body.direction !== "down")) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "direction", issue: "invalid" }] });
  }
  const moved = await movePageSortOrder({
    user,
    id: body.id,
    direction: body.direction,
  });
  if (!moved.ok) {
    return apiError("NOT_FOUND");
  }
  revalidatePageSurfaces();
  return apiSuccess({ data: moved }, { cacheControl: NO_STORE_CACHE });
}
