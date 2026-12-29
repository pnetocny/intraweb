export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { AppearanceForm } from "@/features/admin/AppearanceForm";
import { DEFAULT_APPEARANCE, getSiteAppearance } from "@/lib/appearance";
import { requireSettingsAdmin } from "@/lib/portal-access";

export default async function AppearanceSettingsPage() {
  await requireSettingsAdmin();
  const appearance = await getSiteAppearance();

  return (
    <div>
      <PageHeader
        title="Vzhled"
        description="Název webu a základní brand tokeny. Před uložením se kontroluje kontrast WCAG AA."
      />
      <AppearanceForm
        initialSiteName={appearance.siteName}
        initialTokens={appearance.tokens ?? DEFAULT_APPEARANCE}
        initialDefaultTheme={appearance.defaultTheme}
        logoPath={appearance.logoPath}
        faviconPath={appearance.faviconPath}
      />
    </div>
  );
}
