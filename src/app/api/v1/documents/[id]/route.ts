import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { hasEditorPermission } from "@/lib/permissions";
import { getManagedDocument, softDeleteDocument, updateDocument } from "@/features/documents/document-service";
import { revalidateDocumentSurfaces } from "@/lib/revalidate-portal";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const permission = requireEditorAction(user, "documents", "canView");
  if (isErrorResponse(permission)) {
    return permission;
  }
  const { id } = await context.params;
  const document = await getManagedDocument(user, id);
  if (!document) {
    return apiError("NOT_FOUND");
  }
  return apiSuccess({ data: document }, { cacheControl: NO_STORE_CACHE });
}

function stringArray(value: unknown): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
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
  if (body.status === "PUBLISHED") {
    if (user.role !== "ADMIN" && !hasEditorPermission(user, "documents", "canPublish")) {
      return apiError("FORBIDDEN");
    }
  }

  if (
    (body.status === "DRAFT" || body.status === "ARCHIVED" || body.status === "PUBLISHED") &&
    user.role !== "ADMIN" &&
    !hasEditorPermission(user, "documents", "canEdit")
  ) {
    return apiError("FORBIDDEN");
  }

  const categoryId =
    body.categoryId === undefined
      ? undefined
      : body.categoryId === null
        ? null
        : typeof body.categoryId === "string"
          ? body.categoryId
          : "__invalid__";
  if (categoryId === "__invalid__") {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "categoryId", issue: "invalid_category" }],
    });
  }

  const updated = await updateDocument({
    user,
    id,
    title: typeof body.title === "string" ? body.title : undefined,
    description: typeof body.description === "string" ? body.description : undefined,
    categoryId,
    tags: stringArray(body.tags),
    status: body.status === "DRAFT" || body.status === "PUBLISHED" || body.status === "ARCHIVED" ? body.status : undefined,
    groupIds: stringArray(body.groupIds),
  });
  if (!updated.ok) {
    if (updated.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    if (updated.issue === "max_tags") {
      return apiError("VALIDATION_ERROR", { details: [{ field: "tags", issue: "max_tags" }] });
    }
    return apiError("VALIDATION_ERROR", { details: [{ field: "document", issue: updated.issue }] });
  }
  const { storagePath: _storagePath, ...publicDocument } = updated.document;
  void _storagePath;
  revalidateDocumentSurfaces();
  return apiSuccess({ data: publicDocument }, { cacheControl: NO_STORE_CACHE });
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
  const deleted = await softDeleteDocument(user, id);
  if (!deleted) {
    return apiError("NOT_FOUND");
  }
  revalidateDocumentSurfaces();
  return apiSuccess({ data: { id } }, { cacheControl: NO_STORE_CACHE });
}
