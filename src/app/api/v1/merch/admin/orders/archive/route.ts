import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { archiveClosedMerchOrders, setMerchOrdersArchived } from "@/features/merch/merch-orders";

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
  if (!isRecord(body)) {
    return apiError("VALIDATION_ERROR");
  }
  if (body.allClosed === true) {
    const archived = await archiveClosedMerchOrders({ actor: user });
    if (!archived.ok) {
      return apiError(archived.code);
    }
    return apiSuccess({ data: { updated: archived.updated } });
  }
  const orderIds = Array.isArray(body.orderIds)
    ? body.orderIds.filter((item): item is string => typeof item === "string")
    : typeof body.orderId === "string"
      ? [body.orderId]
      : [];
  const archived = body.archived !== false;
  const result = await setMerchOrdersArchived({
    actor: user,
    orderIds,
    archived,
  });
  if (!result.ok) {
    return apiError(result.code, { message: result.message });
  }
  return apiSuccess({ data: { updated: result.updated } });
}
