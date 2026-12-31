"use client";

import Link from "next/link";
import { AuditArchiveAndRetention } from "@/features/audit/AuditArchiveAndRetention";
import { AuditLogsViewer } from "@/features/audit/AuditLogsViewer";
import type {
  AuditLogPageResult,
  AuditRetentionSettings,
  RecentAuditExportRow,
} from "@/features/audit/audit-service";

export function AuditDashboard({
  activeTab,
  initialLogs,
  retention,
  recentExports,
}: {
  activeTab: "logy" | "archiv";
  initialLogs: AuditLogPageResult;
  retention: AuditRetentionSettings;
  recentExports: RecentAuditExportRow[];
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Sekce auditu">
        <Link
          href="/nastaveni/audit"
          role="tab"
          aria-selected={activeTab === "logy"}
          className={`rounded-[var(--radius)] border px-3.5 py-2 text-[length:14px] font-semibold transition-colors ${
            activeTab === "logy"
              ? "border-[var(--brand-primary)] bg-[var(--surface-muted)] text-[var(--brand-primary)]"
              : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
          }`}
        >
          Prohlížeč logů
        </Link>
        <Link
          href="/nastaveni/audit?zalozka=archiv"
          role="tab"
          aria-selected={activeTab === "archiv"}
          className={`rounded-[var(--radius)] border px-3.5 py-2 text-[length:14px] font-semibold transition-colors ${
            activeTab === "archiv"
              ? "border-[var(--brand-primary)] bg-[var(--surface-muted)] text-[var(--brand-primary)]"
              : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
          }`}
        >
          Archiv a exporty
        </Link>
      </div>

      {activeTab === "archiv" ? (
        <AuditArchiveAndRetention
          initialRetention={retention}
          recentExports={recentExports}
        />
      ) : (
        <AuditLogsViewer initialData={initialLogs} />
      )}
    </div>
  );
}
