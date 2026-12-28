import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { changeMerchOrderStatus } from "@/features/merch/merch-orders";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const { id } = await context.params;
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || (body.status !== "FULFILLED" && body.status !== "CANCELLED")) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "status", issue: "invalid" }] });
  }
  const result = await changeMerchOrderStatus({
    actor: user,
    orderId: id,
    status: body.status,
    reason: typeof body.reason === "string" ? body.reason : undefined,
  });
  if (!result.ok) {
    return apiError(result.code);
  }
  return apiSuccess({ data: { status: body.status, alreadyCancelled: result.alreadyCancelled === true } });
}
