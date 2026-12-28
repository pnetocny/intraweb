export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireSettingsAdmin } from "@/lib/portal-access";

export default async function EditorPermissionsPage() {
  await requireSettingsAdmin();
  return (
    <ShellPage
      title="Oprávnění editorů"
      description="Přidělení práv EDITOR k jednotlivým modulům."
      emptyTitle="Žádná další oprávnění"
      emptyDescription="V tomto přehledu zatím nejsou další práva k úpravě."
    />
  );
}
