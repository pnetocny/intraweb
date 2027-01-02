import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { runBulkContentAction, type BulkAction } from "@/features/admin/bulk-content";
import { revalidateDocumentSurfaces } from "@/lib/revalidate-portal";
import { UNCATEGORIZED_CATEGORY_VALUE } from "@/lib/content-query";
import { isUuid } from "@/lib/uuid";

function isBulkAction(value: unknown): value is BulkAction {
  return (
    value === "publish" ||
    value === "draft" ||
    value === "archive" ||
    value === "trash" ||
    value === "restore" ||
    value === "addTag" ||
    value === "removeTag" ||
    value === "setCategory"
  );
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || !Array.isArray(body.ids) || !isBulkAction(body.action)) {
    return apiError("VALIDATION_ERROR");
  }
  const required =
    body.action === "trash" || body.action === "restore"
      ? "canDelete"
      : body.action === "publish"
        ? "canPublish"
        : "canEdit";
  const permission = requireEditorAction(user, "documents", required);
  if (isErrorResponse(permission)) {
    return permission;
  }
  const rawCategoryId =
    body.categoryId === null
      ? UNCATEGORIZED_CATEGORY_VALUE
      : typeof body.categoryId === "string"
        ? body.categoryId.trim()
        : "";
  if (
    body.action === "setCategory" &&
    rawCategoryId !== UNCATEGORIZED_CATEGORY_VALUE &&
    !isUuid(rawCategoryId)
  ) {
    return apiError("VALIDATION_ERROR", {
      message: "Vyberte platnou cílovou kategorii.",
      details: [{ field: "categoryId", issue: "invalid_category" }],
    });
  }
  const ids = body.ids.filter((item): item is string => typeof item === "string");
  const result = await runBulkContentAction({
    user,
    module: "documents",
    ids,
    action: body.action,
    tag: typeof body.tag === "string" ? body.tag : undefined,
    categoryId: rawCategoryId === UNCATEGORIZED_CATEGORY_VALUE ? null : rawCategoryId || undefined,
  });
  revalidateDocumentSurfaces();
  return apiSuccess({ data: result }, { cacheControl: NO_STORE_CACHE });
}
