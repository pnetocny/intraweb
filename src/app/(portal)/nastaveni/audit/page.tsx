export const instant = false;

import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireSettingsAdmin } from "@/lib/portal-access";
import { prisma } from "@/lib/db";

export default async function AuditSettingsPage() {
  await requireSettingsAdmin();
  const logs = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, action: true, entityType: true, createdAt: true },
  });

  return (
    <div>
      <PageHeader title="Audit" description="Poslední záznamy změn v intrawebu." />
      {logs.length === 0 ? (
        <EmptyState title="Audit je prázdný" description="Zatím nebyla zapsána žádná auditní událost." />
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
          <table className="w-full text-left text-[length:14px] leading-5">
            <thead className="bg-[var(--surface-muted)]">
              <tr>
                <th className="px-3 py-2 font-semibold">Čas</th>
                <th className="px-3 py-2 font-semibold">Akce</th>
                <th className="px-3 py-2 font-semibold">Entita</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id} className="border-t border-[var(--border)]">
                  <td className="px-3 py-2">{log.createdAt.toISOString()}</td>
                  <td className="px-3 py-2">{log.action}</td>
                  <td className="px-3 py-2">{log.entityType}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
