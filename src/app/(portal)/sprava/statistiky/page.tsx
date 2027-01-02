export const instant = false;

import { requireSettingsAdmin } from "@/lib/portal-access";
import { getAnalyticsReport } from "@/features/analytics/analytics-service";
import { AnalyticsDashboard } from "@/features/analytics/AnalyticsDashboard";

export default async function AnalyticsPage() {
  await requireSettingsAdmin();
  const initialReport = await getAnalyticsReport({
    range: "30d",
    device: "all",
  });

  return <AnalyticsDashboard initialReport={initialReport} />;
}
