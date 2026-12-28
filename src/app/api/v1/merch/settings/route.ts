import { apiError, apiSuccess } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";
import { writeAuditLog } from "@/lib/audit";
import { getMerchCreditToCzkRate, setMerchCreditToCzkRate } from "@/features/merch/merch-settings";
import { isPositiveInteger } from "@/features/merch/merch-pricing";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  return apiSuccess({ data: { creditToCzkRate: await getMerchCreditToCzkRate() } });
}

export async function PATCH(req: Request) {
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
  if (!isRecord(body) || !isPositiveInteger(body.creditToCzkRate)) {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "creditToCzkRate", issue: "positive_integer" }],
    });
  }
  try {
    const rate = await setMerchCreditToCzkRate(body.creditToCzkRate, user.id);
    await writeAuditLog({
      actorId: user.id,
      action: "MERCH_RATE_UPDATE",
      entityType: "ModuleConfig",
      payload: { creditToCzkRate: rate },
    });
    return apiSuccess({ data: { creditToCzkRate: rate } });
  } catch {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "creditToCzkRate", issue: "positive_integer" }],
    });
  }
}
