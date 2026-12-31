import { apiError } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import {
  generateSingleAuditExport,
  isAuditExportDataset,
  isAuditExportFormat,
} from "@/features/audit/audit-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }

  const url = new URL(req.url);
  const dataset = url.searchParams.get("dataset") ?? "audit-log";
  const format = (url.searchParams.get("format") ?? "csv").toLowerCase();

  if (!isAuditExportDataset(dataset)) {
    return apiError("VALIDATION_ERROR", {
      message: "Neplatný typ exportu.",
      details: [{ field: "dataset", issue: "invalid" }],
    });
  }
  if (!isAuditExportFormat(format)) {
    return apiError("VALIDATION_ERROR", {
      message: "Neplatný formát exportu. Podporovány jsou csv a jsonl.",
      details: [{ field: "format", issue: "invalid" }],
    });
  }

  const exported = await generateSingleAuditExport({
    actor: user,
    dataset,
    format,
    filters: {
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
      category: url.searchParams.get("category"),
      actor: url.searchParams.get("actor"),
      entityId: url.searchParams.get("entityId"),
      q: url.searchParams.get("q"),
    },
  });

  return new Response(Buffer.from(exported.content, "utf8"), {
    status: 200,
    headers: {
      "Content-Type": exported.contentType,
      "Content-Disposition": `attachment; filename="${exported.fileName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "X-Export-Sha256": exported.sha256,
    },
  });
}
