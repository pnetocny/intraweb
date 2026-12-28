import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { previewMerchOrder } from "@/features/merch/merch-orders";
import { merchFailureResponse } from "@/features/merch/merch-http";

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
  const result = await previewMerchOrder({
    actor: user,
    items: body.items as Array<{ variantId: string; quantity: number }>,
  });
  if (!result.ok) {
    return merchFailureResponse(result);
  }
  return apiSuccess({ data: result.quote });
}
