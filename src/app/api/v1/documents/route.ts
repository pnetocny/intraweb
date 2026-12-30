import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import { createDocumentFromUpload, listManagedDocuments, listReaderDocuments } from "@/features/documents/document-service";
import { hasEditorPermission } from "@/lib/permissions";

function parseList(value: FormDataEntryValue | null): string[] {
  if (typeof value !== "string" || !value.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string");
    }
  } catch {
    return value.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("documents");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const url = new URL(req.url);
  if (url.searchParams.get("view") === "adminPreview") {
    const permission = requireEditorAction(user, "documents", "canView");
    if (isErrorResponse(permission)) {
      return permission;
    }
    return apiSuccess({ data: await listManagedDocuments(user) }, { cacheControl: NO_STORE_CACHE });
  }

  return apiSuccess({ data: await listReaderDocuments(user) }, { cacheControl: NO_STORE_CACHE });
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
  const permission = requireEditorAction(user, "documents", "canCreate");
  if (isErrorResponse(permission)) {
    return permission;
  }

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "file", issue: "required" }] });
  }
  const categoryId = String(form.get("categoryId") ?? "");
  if (!categoryId) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "categoryId", issue: "required" }] });
  }

  const publish = String(form.get("publish") ?? "") === "true";
  if (publish && user.role !== "ADMIN" && !hasEditorPermission(user, "documents", "canPublish")) {
    return apiError("FORBIDDEN");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const created = await createDocumentFromUpload({
    user,
    title: String(form.get("title") ?? file.name),
    description: String(form.get("description") ?? ""),
    categoryId,
    tags: parseList(form.get("tags")),
    groupIds: parseList(form.get("groupIds")),
    isQuickLink: String(form.get("isQuickLink") ?? "") === "true",
    originalName: file.name,
    mimeType: file.type,
    bytes,
    publish,
  });

  if (!created.ok) {
    return apiError("VALIDATION_ERROR", { details: created.errors });
  }
  const { storagePath: _storagePath, ...publicDocument } = created.document;
  void _storagePath;
  return apiSuccess({ data: publicDocument }, { status: 201, cacheControl: NO_STORE_CACHE });
}
