export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireManagementAccess } from "@/lib/portal-access";

export default async function ManageAttendancePage() {
  await requireManagementAccess("attendance");
  return (
    <ShellPage
      title="Správa docházky"
      description="Synchronizace docházky."
      emptyTitle="Žádný stav synchronizace"
      emptyDescription="Zatím není evidovaný žádný běh synchronizace docházky."
    />
  );
}
