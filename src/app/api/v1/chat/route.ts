import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import {
  answerChat,
  ChatRateLimitedError,
  ChatValidationError,
  ChatbotDisabledError,
} from "@/lib/rag/chat";
import { GeminiConfigError, GeminiDimensionError } from "@/lib/adapters/gemini";
import { sanitizeIntegrationError } from "@/lib/adapters/sanitize";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("chatbot");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || typeof body.message !== "string") {
    return apiError("VALIDATION_ERROR", { details: [{ field: "message", issue: "required" }] });
  }

  const history = Array.isArray(body.history)
    ? body.history
        .filter((item): item is { role: "user" | "assistant"; content: string } => {
          return (
            isRecord(item) &&
            (item.role === "user" || item.role === "assistant") &&
            typeof item.content === "string"
          );
        })
        .slice(-8)
    : [];

  try {
    const answer = await answerChat({
      user,
      message: body.message,
      history,
    });
    return apiSuccess({ data: answer });
  } catch (error) {
    if (error instanceof ChatbotDisabledError) {
      return apiError("MODULE_DISABLED");
    }
    if (error instanceof ChatRateLimitedError) {
      return apiError("RATE_LIMITED");
    }
    if (error instanceof ChatValidationError) {
      return apiError("VALIDATION_ERROR", { message: error.message });
    }
    if (error instanceof GeminiConfigError || error instanceof GeminiDimensionError) {
      return apiError("INTEGRATION_UNAVAILABLE", { message: error.message });
    }
    return apiError("INTERNAL_ERROR", { message: sanitizeIntegrationError(error) });
  }
}
