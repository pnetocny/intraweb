export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { ModulesForm } from "@/features/admin/ModulesForm";
import { requireSettingsAdmin } from "@/lib/portal-access";
import { listModuleConfigs } from "@/lib/modules";
import { MODULE_LABELS } from "@/lib/module-keys";

export default async function ModulesSettingsPage() {
  await requireSettingsAdmin();
  const modules = await listModuleConfigs();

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
    </div>
  );
}
