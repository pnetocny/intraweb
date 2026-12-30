import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { runBulkContentAction, type BulkAction } from "@/features/admin/bulk-content";
import { revalidatePageSurfaces } from "@/lib/revalidate-portal";

function isBulkAction(value: unknown): value is BulkAction {
  return (
    value === "archive" ||
    value === "trash" ||
    value === "restore" ||
    value === "publish" ||
    value === "draft"
  );
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || !Array.isArray(body.ids) || !isBulkAction(body.action)) {
    return apiError("VALIDATION_ERROR");
  }
  const permission = requireEditorAction(
    user,
    "pages",
    body.action === "trash" || body.action === "restore"
      ? "canDelete"
      : body.action === "publish"
        ? "canPublish"
        : "canEdit",
  );
  if (isErrorResponse(permission)) {
    return permission;
  }
  const ids = body.ids.filter((item): item is string => typeof item === "string");
  const result = await runBulkContentAction({
    user,
    module: "pages",
    ids,
    action: body.action,
  });
  revalidatePageSurfaces();
  return apiSuccess({ data: result }, { cacheControl: NO_STORE_CACHE });
}
