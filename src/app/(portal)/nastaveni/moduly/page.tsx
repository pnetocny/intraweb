export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { ModulesForm } from "@/features/admin/ModulesForm";
import { MerchRateForm } from "@/features/admin/MerchRateForm";
import { requireSettingsAdmin } from "@/lib/portal-access";
import { listModuleConfigs } from "@/lib/modules";
import { MODULE_LABELS } from "@/lib/module-keys";
import { getMerchCreditToCzkRate } from "@/features/merch/merch-settings";

export default async function ModulesSettingsPage() {
  await requireSettingsAdmin();
  const [modules, creditToCzkRate] = await Promise.all([listModuleConfigs(), getMerchCreditToCzkRate()]);

  return (
    <div>
      <PageHeader
        title="Moduly"
        description="Zapnuté moduly se zobrazí v menu, mobilní liště i vyhledávání. Vypnutý modul z těchto míst zmizí."
      />
      <ModulesForm
        initialModules={modules.map((row) => ({
          ...row,
          label: MODULE_LABELS[row.moduleKey],
        }))}
      />
      <MerchRateForm initialRate={creditToCzkRate} />
    </div>
  );
}
