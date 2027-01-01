export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { AppearanceForm } from "@/features/admin/AppearanceForm";
import { SectionHeroSettingsPanel } from "@/features/admin/SectionHeroSettingsPanel";
import { DEFAULT_APPEARANCE, getSiteAppearance } from "@/lib/appearance";
import { requireSettingsAdmin } from "@/lib/portal-access";
import { listAdminSectionHeroes } from "@/lib/section-hero";

export default async function AppearanceSettingsPage() {
  await requireSettingsAdmin();
  const [appearance, sectionHeroes] = await Promise.all([getSiteAppearance(), listAdminSectionHeroes()]);

  return (
    <div>
      <PageHeader
        title="Vzhled"
        description="Název webu, základní brand tokeny, výchozí motiv a úvodní obrázky pro Domů i všechny sekce hlavního menu. Před uložením se kontroluje kontrast WCAG AA."
      />
      <AppearanceForm
        initialSiteName={appearance.siteName}
        initialTokens={appearance.tokens ?? DEFAULT_APPEARANCE}
        initialDefaultTheme={appearance.defaultTheme}
        logoPath={appearance.logoPath}
        faviconPath={appearance.faviconPath}
      />
      <SectionHeroSettingsPanel initial={sectionHeroes} />
    </div>
  );
}
