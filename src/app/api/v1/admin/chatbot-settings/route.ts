import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { getChatbotSettings, setChatbotInstructions } from "@/lib/chatbot-settings";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  const data = await getChatbotSettings();
  return apiSuccess({ data }, { cacheControl: NO_STORE_CACHE });
}

export async function PATCH(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }

  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "body", issue: "expected_object" }],
    });
  }

  const resetToDefault = body.resetToDefault === true;
  const result = await setChatbotInstructions(user, body.instructions, {
    resetToDefault,
  });
  if (!result.ok) {
    return apiError(result.code, {
      message: result.message,
      details:
        result.code === "VALIDATION_ERROR"
          ? [{ field: "instructions", issue: "invalid" }]
          : [],
    });
  }

  return apiSuccess({ data: result.data }, { cacheControl: NO_STORE_CACHE });
}
