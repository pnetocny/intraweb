import { apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { listEnabledModules } from "@/lib/modules";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { searchPortal } from "@/lib/search";
import { recordServerAnalyticsEvent } from "@/features/analytics/analytics-record";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const url = new URL(req.url);
  const query = url.searchParams.get("q") ?? "";
  const enabledModules = await listEnabledModules();
  const data = await searchPortal({ user, query, enabledModules });

  if (query.trim().length >= 2) {
    void recordServerAnalyticsEvent({
      eventType: "SEARCH",
      userId: user.id,
      path: "/vyhledavani",
      targetLabel: query,
      targetType: "SEARCH",
      resultCount: data.length,
      req,
    });
  }

  return apiSuccess({ data }, { cacheControl: NO_STORE_CACHE });
}
