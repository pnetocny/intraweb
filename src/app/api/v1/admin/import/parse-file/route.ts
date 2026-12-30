import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { isModuleEnabled } from "@/lib/modules";
import { canAccessContentImport } from "@/lib/permissions";
import { getMaxUploadBytes } from "@/lib/uploads";
import { parseImportSourceFile } from "@/features/import/import-file";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const newsEnabled = await isModuleEnabled("news");
  if (!canAccessContentImport(user, newsEnabled)) {
    return apiError("FORBIDDEN");
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "file", issue: "invalid_form_data" }],
    });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return apiError("VALIDATION_ERROR", {
      message: "Vyberte soubor .docx, .md nebo .txt.",
      details: [{ field: "file", issue: "required" }],
    });
  }
  if (file.size > getMaxUploadBytes()) {
    return apiError("VALIDATION_ERROR", {
      message: "Soubor překračuje maximální povolenou velikost.",
      details: [{ field: "file", issue: "file_too_large" }],
    });
  }

  const parsed = await parseImportSourceFile({
    fileName: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });

  if (!parsed.ok) {
    const message =
      parsed.issue === "unsupported_extension"
        ? "Nepodporovaný formát souboru. Povolené jsou pouze .docx, .md a .txt."
        : parsed.issue === "content_mismatch"
          ? "Obsah souboru neodpovídá zvolené příponě."
          : parsed.issue === "empty_file"
            ? "Soubor neobsahuje žádný čitelný text."
            : "Soubor se nepodařilo převést do textu.";
    return apiError("VALIDATION_ERROR", {
      message,
      details: [{ field: "file", issue: parsed.issue }],
    });
  }

  return apiSuccess(
    { data: { fileName: file.name, text: parsed.text } },
    { cacheControl: NO_STORE_CACHE },
  );
}
