export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requireSettingsAdmin } from "@/lib/portal-access";
import { loadMandatoryReadReport } from "@/features/admin/read-receipt-report";
import { formatPragueDateTime } from "@/lib/prague-time";
import { MandatoryReminderForm } from "@/features/admin/MandatoryReminderForm";
import { getMandatoryReminderMinutes } from "@/lib/news-settings";

export default async function MandatoryReadsSettingsPage() {
  await requireSettingsAdmin();
  const [report, reminderMinutes] = await Promise.all([loadMandatoryReadReport(), getMandatoryReminderMinutes()]);

  return (
    <div>
      <PageHeader title="Povinné čtení" description="Přehled potvrzení povinných článků. CSV export je dostupný jen správci." />
      <MandatoryReminderForm initialMinutes={reminderMinutes} />
      <p className="mb-4">
        <a
          href="/api/v1/admin/read-receipts/export"
          className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Stáhnout CSV
        </a>
      </p>
      {report.articles.length === 0 ? (
        <p className="text-[length:14px] text-[var(--text-muted)]">Žádný publikovaný povinný článek.</p>
      ) : (
        report.articles.map((article) => (
          <section key={article.id} className="mb-6 overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
            <h2 className="bg-[var(--surface-muted)] px-3 py-2 text-[length:16px] font-semibold">
              {article.title} · verze {article.version}
            </h2>
            <table className="w-full text-left text-[length:14px]">
              <thead>
                <tr>
                  <th className="px-3 py-2">Uživatel</th>
                  <th className="px-3 py-2">Stav</th>
                  <th className="px-3 py-2">Potvrzeno</th>
                </tr>
              </thead>
              <tbody>
                {report.users.map((user) => {
                  const receipt = report.receipts.find(
                    (item) =>
                      item.userId === user.id &&
                      item.articleId === article.id &&
                      item.articleVersion === article.version,
                  );
                  return (
                    <tr key={user.id} className="border-t border-[var(--border)]">
                      <td className="px-3 py-2">
                        {user.name} ({user.email})
                      </td>
                      <td className="px-3 py-2">{receipt ? "Potvrzeno" : "Nepotvrzeno"}</td>
                      <td className="px-3 py-2">{receipt ? formatPragueDateTime(receipt.readAt) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))
      )}
    </div>
  );
}
