import { apiError, apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";
import { listCreditBalances } from "@/features/merch/merch-credits";

export async function GET(req: Request) {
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
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  return apiSuccess({ data: await listCreditBalances() });
}
