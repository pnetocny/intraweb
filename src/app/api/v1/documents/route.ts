import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireEditorAction } from "@/lib/require-editor";
import {
  createDocumentFromUpload,
  listManagedDocuments,
  listReaderDocuments,
  resolveDocumentListBlock,
} from "@/features/documents/document-service";
import { hasEditorPermission } from "@/lib/permissions";
import { getMaxUploadBytes, getMaxUploadMb } from "@/lib/uploads";
import { revalidateDocumentSurfaces } from "@/lib/revalidate-portal";
import { isUuid } from "@/lib/uuid";
import { serializeDocumentListTagSlugs } from "@/lib/document-list-block";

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

  if (url.searchParams.get("mode") === "documentListCount") {
    const rawLimit = Number(url.searchParams.get("limit") ?? "50");
    const rawTagGroupsJson = url.searchParams.get("tagGroupsJson") ?? "";
    const rawTagInputs = [
      ...url.searchParams.getAll("tagSlug"),
      ...url.searchParams.getAll("tag"),
    ];
    const resolved = await resolveDocumentListBlock(
      user,
      {
        categoryId: url.searchParams.get("categoryId") ?? "",
        tagGroupsJson: rawTagGroupsJson,
        tagSlug: rawTagGroupsJson ? "" : serializeDocumentListTagSlugs(rawTagInputs),
        sortBy: url.searchParams.get("sortBy") ?? "title_asc",
        limit: Number.isFinite(rawLimit) ? rawLimit : 50,
        showArchived: url.searchParams.get("showArchived") === "true",
      },
      { moduleEnabledOverride: true },
    );
    return apiSuccess(
      {
        data: {
          totalMatches: resolved.totalMatches,
          visibleCount: resolved.items.length,
        },
      },
      { cacheControl: NO_STORE_CACHE },
    );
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

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError("VALIDATION_ERROR", {
      message: `Soubor se nepodařilo přečíst. Zkontrolujte, zda nepřekračuje limit ${getMaxUploadMb()} MB.`,
      details: [{ field: "file", issue: "invalid_form_data" }],
    });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return apiError("VALIDATION_ERROR", {
      message: "Vyberte soubor PDF, DOCX, XLSX nebo TXT.",
      details: [{ field: "file", issue: "required" }],
    });
  }
  if (file.size === 0) {
    return apiError("VALIDATION_ERROR", {
      message: "Soubor je prázdný.",
      details: [{ field: "file", issue: "empty_file" }],
    });
  }
  if (file.size > getMaxUploadBytes()) {
    return apiError("VALIDATION_ERROR", {
      message: `Soubor překračuje povolený limit velikosti (${getMaxUploadMb()} MB).`,
      details: [{ field: "file", issue: "file_too_large" }],
    });
  }
  const rawCategoryId = String(form.get("categoryId") ?? "").trim();
  if (rawCategoryId && !isUuid(rawCategoryId)) {
    return apiError("VALIDATION_ERROR", {
      message: "Vyberte platnou kategorii dokumentu nebo možnost Bez kategorie.",
      details: [{ field: "categoryId", issue: "invalid_category" }],
    });
  }
  const categoryId = rawCategoryId || null;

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
    const firstIssue = created.errors[0]?.issue;
    const message =
      firstIssue === "file_too_large"
        ? `Soubor překračuje povolený limit velikosti (${getMaxUploadMb()} MB).`
        : firstIssue === "unsupported_extension" || firstIssue === "unsupported_mime" || firstIssue === "content_mismatch"
          ? "Povolené jsou pouze soubory PDF, DOCX, XLSX a TXT s odpovídajícím obsahem."
          : firstIssue === "max_tags"
            ? "Na dokument lze přiřadit nejvýše 5 štítků."
            : "Dokument se nepodařilo ověřit.";
    return apiError("VALIDATION_ERROR", { message, details: created.errors });
  }
  const { storagePath: _storagePath, ...publicDocument } = created.document;
  void _storagePath;
  revalidateDocumentSurfaces();
  return apiSuccess({ data: publicDocument }, { status: 201, cacheControl: NO_STORE_CACHE });
}
