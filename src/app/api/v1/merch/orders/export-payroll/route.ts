import { apiError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";
import { buildPayrollCsv } from "@/features/merch/merch-export";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("merch");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }
  const admin = requireAdmin(user);
  if (isErrorResponse(admin)) {
    return admin;
  }
  const url = new URL(req.url);
  const includeArchived = url.searchParams.get("archivovane") === "1";
  const csv = await buildPayrollCsv({ includeArchived });
  await writeAuditLog({
    actorId: user.id,
    action: "MERCH_PAYROLL_EXPORT",
    entityType: "MerchOrder",
    payload: { format: "csv", includeArchived },
  });
  return new Response(Buffer.from(csv, "utf8"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="merch-mzdy.csv"',
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
