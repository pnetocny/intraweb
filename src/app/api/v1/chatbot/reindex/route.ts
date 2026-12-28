import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";
import { reindexAllPublishedContent } from "@/lib/rag/reindex";
import { GeminiConfigError } from "@/lib/adapters/gemini";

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
    return apiSuccess({
      data: {
        ...summary,
        note: "Statické Page a FormDefinition nejsou součástí DocumentChunk a v této fázi se neindexují.",
      },
    });
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      return apiError("INTEGRATION_UNAVAILABLE", { message: error.message });
    }
    return apiError("INTERNAL_ERROR");
  }
}
