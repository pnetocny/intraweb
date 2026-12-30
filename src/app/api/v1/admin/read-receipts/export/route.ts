import { apiError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";
import { buildReadReceiptCsv, loadMandatoryReadReport } from "@/features/admin/read-receipt-report";
import { isUuid } from "@/lib/uuid";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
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
  const articleId = url.searchParams.get("articleId") ?? undefined;
  if (articleId && !isUuid(articleId)) {
    return apiError("NOT_FOUND");
  }
  const report = await loadMandatoryReadReport(articleId);
  const csv = buildReadReceiptCsv({ articles: report.articles });

  await writeAuditLog({
    actorId: user.id,
    action: "READ_RECEIPT_EXPORT",
    entityType: "ReadReceipt",
    payload: { articleId: articleId ?? null },
  });

  return new Response(Buffer.from(csv, "utf8"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="povinne-cteni.csv"',
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
