import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import {
  answerChat,
  ChatPiiBlockedError,
  ChatRateLimitedError,
  ChatValidationError,
  ChatbotDisabledError,
} from "@/lib/rag/chat";
import { RAG_MAX_HISTORY_MESSAGES } from "@/lib/rag/limits";
import { formatGeminiErrorCzech, GeminiConfigError, GeminiDimensionError } from "@/lib/adapters/gemini";
import { sanitizeIntegrationError } from "@/lib/adapters/sanitize";
import { parseTagSlugs } from "@/lib/tag-query";
import { recordServerAnalyticsEvent } from "@/features/analytics/analytics-record";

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
        .slice(-RAG_MAX_HISTORY_MESSAGES)
    : [];

  try {
    const tagSlugs = Array.isArray(body.tagSlugs)
      ? parseTagSlugs(body.tagSlugs.filter((item): item is string => typeof item === "string"))
      : typeof body.tagSlugs === "string"
        ? parseTagSlugs(body.tagSlugs)
        : [];
    const answer = await answerChat({
      user,
      message: body.message,
      history,
      tagSlugs,
    });
    void recordServerAnalyticsEvent({
      eventType: "CHAT_QUERY",
      userId: user.id,
      path: "/asistent",
      targetLabel: "ok",
      targetType: "CHAT",
      req,
    });
    return apiSuccess({ data: answer }, { cacheControl: NO_STORE_CACHE });
  } catch (error) {
    if (error instanceof ChatbotDisabledError) {
      return apiError("MODULE_DISABLED");
    }
    if (error instanceof ChatRateLimitedError) {
      void recordServerAnalyticsEvent({
        eventType: "CHAT_QUERY",
        userId: user.id,
        path: "/asistent",
        targetLabel: "rate_limited",
        targetType: "CHAT",
        req,
      });
      return apiError("RATE_LIMITED");
    }
    if (error instanceof ChatPiiBlockedError) {
      void recordServerAnalyticsEvent({
        eventType: "CHAT_QUERY",
        userId: user.id,
        path: "/asistent",
        targetLabel: "pii_blocked",
        targetType: "CHAT",
        req,
      });
      return apiError("VALIDATION_ERROR", {
        message: error.message,
        details: [{ field: "message", issue: `pii_blocked_${error.reason}` }],
      });
    }
    if (error instanceof ChatValidationError) {
      return apiError("VALIDATION_ERROR", { message: error.message });
    }
    void recordServerAnalyticsEvent({
      eventType: "CHAT_QUERY",
      userId: user.id,
      path: "/asistent",
      targetLabel: "error",
      targetType: "CHAT",
      req,
    });
    if (error instanceof GeminiConfigError || error instanceof GeminiDimensionError) {
      return apiError("INTEGRATION_UNAVAILABLE", { message: formatGeminiErrorCzech(error) });
    }
    return apiError("INTERNAL_ERROR", { message: sanitizeIntegrationError(error) });
  }
}
