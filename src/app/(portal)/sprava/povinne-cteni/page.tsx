export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requireMandatoryReadManagement } from "@/lib/portal-access";
import { listMandatoryReadSummaries } from "@/features/admin/read-receipt-report";
import { MandatoryReadBoard } from "@/features/admin/MandatoryReadBoard";
import { ErrorState } from "@/components/shared/ErrorState";

export default async function ManageMandatoryReadsPage() {
  const user = await requireMandatoryReadManagement();
  const result = await listMandatoryReadSummaries(user);

  return (
    <div>
      <PageHeader
        title="Povinné čtení"
        description="Souhrn potvrzení povinných zpráv. Rozkliknutím zobrazíte příjemce a jejich stav."
      />
      {user.role === "ADMIN" ? (
        <p className="mb-4">
          <a
            href="/nastaveni/povinne-cteni"
            className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
          >
            Interval připomenutí
          </a>
        </p>
      ) : null}
      {result.ok ? (
        <MandatoryReadBoard articles={result.data} />
      ) : (
        <ErrorState message="Přehled povinného čtení se nepodařilo načíst." />
      )}
    </div>
  );
}
