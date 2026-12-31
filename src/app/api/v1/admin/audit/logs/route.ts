import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { queryAuditLogs } from "@/features/audit/audit-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }

  const url = new URL(req.url);
  const pageRaw = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
  const pageSizeRaw = Number.parseInt(url.searchParams.get("pageSize") ?? "25", 10);

  const result = await queryAuditLogs({
    from: url.searchParams.get("from"),
    to: url.searchParams.get("to"),
    category: url.searchParams.get("category"),
    actor: url.searchParams.get("actor"),
    entityId: url.searchParams.get("entityId"),
    q: url.searchParams.get("q"),
    page: Number.isFinite(pageRaw) ? pageRaw : 1,
    pageSize: Number.isFinite(pageSizeRaw) ? pageSizeRaw : 25,
  });

  return apiSuccess({ data: result }, { cacheControl: NO_STORE_CACHE });
}
