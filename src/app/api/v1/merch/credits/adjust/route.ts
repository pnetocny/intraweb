import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";
import { adjustCredits } from "@/features/merch/merch-credits";
import { isUuid } from "@/lib/uuid";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const admin = requireAdmin(user);
  if (isErrorResponse(admin)) {
    return admin;
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || typeof body.userId !== "string" || !isUuid(body.userId)) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "userId", issue: "required" }] });
  }
  const result = await adjustCredits({
    actor: user,
    userId: body.userId,
    delta: typeof body.delta === "number" ? body.delta : Number.NaN,
    reason: typeof body.reason === "string" ? body.reason : "",
  });
  if (!result.ok) {
    if (result.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    if (result.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    return apiError("VALIDATION_ERROR", { details: [{ field: result.issue, issue: result.issue }] });
  }
  return apiSuccess({ data: { balance: result.balance } });
}
