import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { isModuleEnabled } from "@/lib/modules";
import { canAccessContentImport } from "@/lib/permissions";
import { GeminiConfigError } from "@/lib/adapters/gemini";
import { AnalyzeImportRequestSchema } from "@/features/import/import-schema";
import { analyzeImportContent } from "@/features/import/import-analyzer";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const newsEnabled = await isModuleEnabled("news");
  if (!canAccessContentImport(user, newsEnabled)) {
    return apiError("FORBIDDEN");
  }

  const rawBody = await readJsonBody(req);
  if (rawBody instanceof Response) {
    return rawBody;
  }

  const parsed = AnalyzeImportRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError("VALIDATION_ERROR", {
      message: parsed.error.issues[0]?.message ?? "Zadané údaje pro rozbor nejsou platné.",
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join(".") || "body",
        issue: issue.code,
      })),
    });
  }

  try {
    const result = await analyzeImportContent({
      user,
      request: parsed.data,
    });
    return apiSuccess({ data: result }, { cacheControl: NO_STORE_CACHE });
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      return apiError("INTEGRATION_UNAVAILABLE", {
        message: error.message,
      });
    }
    return apiError("INTERNAL_ERROR");
  }
}
