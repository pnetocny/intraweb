import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";
import { reindexAllPublishedContent } from "@/lib/rag/reindex";
import { formatGeminiErrorCzech, GeminiConfigError } from "@/lib/adapters/gemini";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("chatbot");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const admin = requireAdmin(user);
  if (isErrorResponse(admin)) {
    return admin;
  }

  try {
    const summary = await reindexAllPublishedContent(user.id);
    return apiSuccess(
      {
        data: {
          ...summary,
          note: "Indexovány publikované aktuality, dokumenty a statické stránky; formuláře (FormDefinition) do RAG indexu nepatří.",
        },
      },
      { cacheControl: NO_STORE_CACHE },
    );
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      return apiError("INTEGRATION_UNAVAILABLE", { message: formatGeminiErrorCzech(error) });
    }
    return apiError("INTERNAL_ERROR");
  }
}
