export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requireSettingsAdmin } from "@/lib/portal-access";
import { getAdminHomeSettings } from "@/lib/home-settings";
import { HomeSettingsForm } from "@/features/admin/HomeSettingsForm";

export default async function HomeSettingsPage() {
  await requireSettingsAdmin();
  const initial = await getAdminHomeSettings();

  return (
    <div>
      <PageHeader
        title="Domovská stránka"
        description="Počet posledních aktualit a anket a globální výchozí pořadí widgetů na domovské stránce."
      />
      <HomeSettingsForm initial={initial} />
    </div>
  );
}
