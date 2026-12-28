export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireSettingsAdmin } from "@/lib/portal-access";

export default async function UsersSettingsPage() {
  await requireSettingsAdmin();
  return (
    <ShellPage
      title="Uživatelé a skupiny"
      description="Správa účtů a skupin position, division a location."
      emptyTitle="Žádné další účty k úpravě"
      emptyDescription="V tomto přehledu zatím nejsou připravené žádné další záznamy k editaci."
    />
  );
}
