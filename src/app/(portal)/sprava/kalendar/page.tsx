export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireManagementAccess } from "@/lib/portal-access";

export default async function ManageCalendarPage() {
  await requireManagementAccess("calendar");
  return (
    <ShellPage
      title="Správa kalendáře"
      description="Zdroje kalendáře."
      emptyTitle="Žádné zdroje"
      emptyDescription="Zatím nejsou nastavené žádné zdroje kalendáře."
    />
  );
}
