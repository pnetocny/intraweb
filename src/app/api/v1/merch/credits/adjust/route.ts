import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isRecord, readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { revalidateMerchSurfaces } from "@/lib/revalidate-portal";
import { adjustCredits, canManageMerchCredits } from "@/features/merch/merch-credits";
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
  if (!canManageMerchCredits(user)) {
    return apiError("FORBIDDEN");
  }
  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body) || typeof body.userId !== "string" || !isUuid(body.userId)) {
    return apiError("VALIDATION_ERROR", {
      message: "Vyberte platného zaměstnance.",
      details: [{ field: "userId", issue: "required" }],
    });
  }
  const result = await adjustCredits({
    actor: user,
    userId: body.userId,
    delta: typeof body.delta === "number" ? body.delta : Number.NaN,
    reason: typeof body.reason === "string" ? body.reason : "",
    allowNegativeBalance: body.allowNegativeBalance === true,
  });
  if (!result.ok) {
    if (result.issue === "not_found") {
      return apiError("NOT_FOUND");
    }
    if (result.issue === "forbidden") {
      return apiError("FORBIDDEN");
    }
    if (result.issue === "negative_balance") {
      return apiError("VALIDATION_ERROR", {
        message: `Výsledný zůstatek by byl záporný (${result.nextBalance} kreditů, aktuálně ${result.currentBalance}). Pokud jde o korekci, povolte záporný zůstatek.`,
        details: [{ field: "delta", issue: "negative_balance" }],
      });
    }
    if (result.issue === "inactive_user") {
      return apiError("VALIDATION_ERROR", {
        message: "Účet zaměstnance je neaktivní.",
        details: [{ field: "userId", issue: "inactive_user" }],
      });
    }
    if (result.issue === "reason_required") {
      return apiError("VALIDATION_ERROR", {
        message: "Zadejte důvod úpravy kreditů.",
        details: [{ field: "reason", issue: "reason_required" }],
      });
    }
    if (result.issue === "reason_too_long") {
      return apiError("VALIDATION_ERROR", {
        message: "Důvod úpravy je příliš dlouhý (max. 300 znaků).",
        details: [{ field: "reason", issue: "reason_too_long" }],
      });
    }
    return apiError("VALIDATION_ERROR", {
      message: "Zadejte nenulovou celočíselnou hodnotu kreditů.",
      details: [{ field: "delta", issue: result.issue }],
    });
  }
  revalidateMerchSurfaces();
  return apiSuccess({ data: { balance: result.balance } }, { cacheControl: NO_STORE_CACHE });
}
