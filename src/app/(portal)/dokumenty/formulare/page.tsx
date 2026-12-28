export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";

export default async function FormsPage() {
  await requirePortalUser();
  await requireEnabledModule("documents");
  return (
    <ShellPage
      title="Formuláře"
      description="Jednoduché formuláře intrawebu."
      emptyTitle="Žádné formuláře"
      emptyDescription="Zatím tu nejsou žádné formuláře k vyplnění."
    />
  );
}
