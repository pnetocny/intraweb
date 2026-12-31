export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requireSettingsAdmin } from "@/lib/portal-access";
import { firstSearchParam } from "@/lib/content-query";
import {
  getAuditRetentionSettings,
  listRecentAuditExports,
  queryAuditLogs,
} from "@/features/audit/audit-service";
import { AuditDashboard } from "@/features/audit/AuditDashboard";

export default async function AuditSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ zalozka?: string | string[] }>;
}) {
  await requireSettingsAdmin();
  const params = await searchParams;
  const activeTab = firstSearchParam(params.zalozka) === "archiv" ? "archiv" : "logy";

  const [initialLogs, retention, recentExports] = await Promise.all([
    queryAuditLogs({ page: 1, pageSize: 25 }),
    getAuditRetentionSettings(),
    listRecentAuditExports(25),
  ]);

  return (
    <div>
      <PageHeader
        title="Audit a logy"
        description="Dohledatelnost změn, retenční politika a důkazní exporty s kontrolními součty."
      />
      <AuditDashboard
        activeTab={activeTab}
        initialLogs={initialLogs}
        retention={retention}
        recentExports={recentExports}
      />
    </div>
  );
}
