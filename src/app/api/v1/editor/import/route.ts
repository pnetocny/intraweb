import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { hasEditorPermission } from "@/lib/permissions";
import { getMaxUploadBytes } from "@/lib/uploads";
import { importEditorFile } from "@/lib/blocknote-import";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const canImport =
    user.role === "ADMIN" ||
    hasEditorPermission(user, "news", "canCreate") ||
    hasEditorPermission(user, "news", "canEdit");
  if (!canImport) {
    return apiError("FORBIDDEN");
  }

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "file", issue: "required" }] });
  }
  if (file.size > getMaxUploadBytes()) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "file", issue: "file_too_large" }] });
  }

  const imported = await importEditorFile({
    fileName: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });
  if (!imported.ok) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "file", issue: imported.issue }] });
  }
  return apiSuccess({ data: { blocks: imported.blocks } });
}
