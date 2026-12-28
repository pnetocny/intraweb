import { apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { getCreditBalance } from "@/features/merch/merch-credits";
import { getMerchCreditToCzkRate } from "@/features/merch/merch-settings";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  const [balance, creditToCzkRate] = await Promise.all([
    getCreditBalance(user.id),
    getMerchCreditToCzkRate(),
  ]);
  return apiSuccess({ data: { balance, creditToCzkRate } });
}
