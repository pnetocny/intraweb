import { apiError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { buildMandatoryReadCsv, loadMandatoryReadDetail } from "@/features/admin/read-receipt-report";
import { isUuid } from "@/lib/uuid";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError("NOT_FOUND");
  }

  const result = await loadMandatoryReadDetail(user, id);
  if (!result.ok) {
    return apiError(result.code);
  }

  const csv = buildMandatoryReadCsv(result.data);
  await writeAuditLog({
    actorId: user.id,
    action: "READ_RECEIPT_EXPORT",
    entityType: "ReadReceipt",
    payload: { articleId: id },
  });

  return new Response(Buffer.from(csv, "utf8"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="povinne-cteni-${result.data.slug}.csv"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
