import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { canManageMerchCredits } from "@/features/merch/merch-credits";
import {
  CreditImportParseError,
  isCreditImportMode,
  MAX_CREDIT_IMPORT_BYTES,
  parseCreditImportFile,
  previewCreditImport,
} from "@/features/merch/merch-credit-import";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  if (!canManageMerchCredits(user)) {
    return apiError("FORBIDDEN");
  }

  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_CREDIT_IMPORT_BYTES + 65_536) {
      return apiError("VALIDATION_ERROR", {
        message: "Soubor překračuje maximální povolenou velikost 5 MB.",
        details: [{ field: "file", issue: "too_large" }],
      });
    }
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return apiError("VALIDATION_ERROR", {
      message: "Nepodařilo se načíst nahraný formulář se souborem.",
      details: [{ field: "file", issue: "invalid_multipart" }],
    });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return apiError("VALIDATION_ERROR", {
      message: "Vyberte soubor .xlsx nebo .csv pro import kreditů.",
      details: [{ field: "file", issue: "required" }],
    });
  }

  if (file.size === 0) {
    return apiError("VALIDATION_ERROR", {
      message: "Nahraný soubor je prázdný.",
      details: [{ field: "file", issue: "empty" }],
    });
  }

  if (file.size > MAX_CREDIT_IMPORT_BYTES) {
    return apiError("VALIDATION_ERROR", {
      message: "Soubor překračuje maximální povolenou velikost 5 MB.",
      details: [{ field: "file", issue: "too_large" }],
    });
  }

  const modeRaw = formData.get("mode");
  const mode = typeof modeRaw === "string" ? modeRaw : "DELTA";
  if (!isCreditImportMode(mode)) {
    return apiError("VALIDATION_ERROR", {
      message: "Neplatný režim importu. Zvolte DELTA nebo SET_TARGET.",
      details: [{ field: "mode", issue: "invalid" }],
    });
  }

  const allowNegativeBalance = formData.get("allowNegativeBalance") === "true";

  const bytes = new Uint8Array(await file.arrayBuffer());
  let parsedRows;
  try {
    parsedRows = parseCreditImportFile({
      fileName: file.name,
      mimeType: file.type,
      bytes,
    });
  } catch (error) {
    if (error instanceof CreditImportParseError) {
      return apiError("VALIDATION_ERROR", {
        message: error.message,
        details: [{ field: "file", issue: "parse_error" }],
      });
    }
    throw error;
  }

  const preview = await previewCreditImport({
    actor: user,
    mode,
    allowNegativeBalance,
    rows: parsedRows,
  });
  if (!preview.ok) {
    return apiError("FORBIDDEN");
  }

  return apiSuccess({ data: preview.data }, { cacheControl: NO_STORE_CACHE });
}
