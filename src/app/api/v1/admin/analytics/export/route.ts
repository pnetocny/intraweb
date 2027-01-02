import { apiError, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { pragueTodayIsoDate } from "@/lib/prague-time";
import {
  parseAnalyticsDeviceFilter,
  parseAnalyticsRange,
} from "@/features/analytics/analytics-sanitize";
import { exportAnalyticsCsv } from "@/features/analytics/analytics-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN", {
      message: "Export statistik je dostupný pouze administrátorům.",
    });
  }

  const url = new URL(req.url);
  const range = parseAnalyticsRange(url.searchParams.get("range"));
  const device = parseAnalyticsDeviceFilter(url.searchParams.get("device"));

  const csv = await exportAnalyticsCsv({ range, device });
  const fileName = `statistiky-intraweb-${range}-${pragueTodayIsoDate()}.csv`;

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": NO_STORE_CACHE,
    },
  });
}
