import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { listOwnMerchOrders, placeMerchOrder } from "@/features/merch/merch-orders";
import { merchFailureResponse } from "@/features/merch/merch-http";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  return apiSuccess({ data: await listOwnMerchOrders(user) });
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || !Array.isArray(body.items)) {
    return apiError("VALIDATION_ERROR", { details: [{ field: "items", issue: "required" }] });
  }
  const result = await placeMerchOrder({
    actor: user,
    orderUserId: typeof body.userId === "string" ? body.userId : undefined,
    items: body.items as Array<{ variantId: string; quantity: number }>,
    payrollDeductionConsent: body.payrollDeductionConsent === true,
    expectedCreditsSpent: typeof body.expectedCreditsSpent === "number" ? body.expectedCreditsSpent : Number.NaN,
    expectedCashTopUpCzk: typeof body.expectedCashTopUpCzk === "number" ? body.expectedCashTopUpCzk : Number.NaN,
  });
  if (!result.ok) {
    return merchFailureResponse(result);
  }
  return apiSuccess({ data: { orderId: result.orderId, quote: result.quote, status: "CONFIRMED" } }, { status: 201 });
}
