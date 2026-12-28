export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";

export default async function CalendarPage() {
  await requirePortalUser();
  await requireEnabledModule("calendar");
  return (
    <ShellPage
      title="Kalendář"
      description="Nejbližší události."
      emptyTitle="Žádné události"
      emptyDescription="V kalendáři zatím nejsou žádné události k zobrazení."
    />
  );
}
