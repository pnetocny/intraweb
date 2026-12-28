export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireSettingsAdmin } from "@/lib/portal-access";

export default async function MandatoryReadsSettingsPage() {
  await requireSettingsAdmin();
  return (
    <ShellPage
      title="Povinné čtení"
      description="Přehled potvrzení povinných článků."
      emptyTitle="Žádná potvrzení"
      emptyDescription="Zatím nejsou evidovaná žádná potvrzení povinného čtení."
    />
  );
}
