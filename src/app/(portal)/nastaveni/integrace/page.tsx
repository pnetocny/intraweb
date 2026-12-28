export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireSettingsAdmin } from "@/lib/portal-access";

export default async function IntegrationsSettingsPage() {
  await requireSettingsAdmin();
  return (
    <ShellPage
      title="Integrace"
      description="Stav napojení ADFS, Giriton, Slack a kalendáře."
      emptyTitle="Žádné záznamy synchronizace"
      emptyDescription="Zatím není evidovaný žádný úspěšný ani chybový běh integrace."
    />
  );
}
