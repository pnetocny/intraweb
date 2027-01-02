import { apiError, createRequestId, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import {
  parseAnalyticsDeviceFilter,
  parseAnalyticsRange,
} from "@/features/analytics/analytics-sanitize";
import { getAnalyticsReport } from "@/features/analytics/analytics-service";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN", {
      message: "Statistiky používání intranetu jsou dostupné pouze administrátorům.",
    });
  }

  const url = new URL(req.url);
  const range = parseAnalyticsRange(url.searchParams.get("range"));
  const device = parseAnalyticsDeviceFilter(url.searchParams.get("device"));

  const data = await getAnalyticsReport({ range, device });
  return new Response(JSON.stringify({ data }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": NO_STORE_CACHE,
      "X-Content-Type-Options": "nosniff",
      "x-request-id": createRequestId(),
    },
  });
}
