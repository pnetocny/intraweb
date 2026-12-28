export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";

export default async function AttendancePage() {
  await requirePortalUser();
  await requireEnabledModule("attendance");
  return (
    <ShellPage
      title="Docházka"
      description="Přehled docházky."
      emptyTitle="Docházka není k dispozici"
      emptyDescription="Pro tento den zatím nejsou žádné záznamy docházky."
    />
  );
}
