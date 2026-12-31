export const instant = false;

import Link from "next/link";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireSettingsAdmin } from "@/lib/portal-access";
import { MandatoryReminderForm } from "@/features/admin/MandatoryReminderForm";
import { getMandatoryNewsSettings } from "@/lib/news-settings";

export default async function MandatoryReadsSettingsPage() {
  await requireSettingsAdmin();
  const settings = await getMandatoryNewsSettings();

  return (
    <div>
      <PageHeader
        title="Povinné čtení"
        description="Časování povinného modalu a interval připomenutí povinných zpráv. Přehled potvrzení je ve Správě obsahu."
      />
      <MandatoryReminderForm
        initialMinutes={settings.mandatoryReminderMinutes}
        initialCountdownSeconds={settings.mandatoryModalCountdownSeconds}
      />
      <p className="mb-4 flex flex-wrap gap-4">
        <Link
          href="/nastaveni/domov"
          className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Nastavení domovské stránky
        </Link>
        <a
          href="/sprava/povinne-cteni"
          className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Otevřít přehled povinného čtení
        </a>
        <a
          href="/api/v1/admin/read-receipts/export"
          className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Stáhnout CSV
        </a>
      </p>
    </div>
  );
}
