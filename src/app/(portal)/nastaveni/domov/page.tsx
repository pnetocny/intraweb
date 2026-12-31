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
        description="Úvodní hero banner, počet posledních aktualit, globální výchozí pořadí widgetů a odpočet povinného čtení."
      />
      <HomeSettingsForm initial={initial} />
    </div>
  );
}
