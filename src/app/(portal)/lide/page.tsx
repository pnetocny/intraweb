export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";

export default async function PeoplePage() {
  await requirePortalUser();
  await requireEnabledModule("people");
  return (
    <ShellPage
      title="Lidé"
      description="Adresář zaměstnanců."
      emptyTitle="Adresář je prázdný"
      emptyDescription="Zatím tu nejsou žádní lidé k zobrazení."
    />
  );
}
