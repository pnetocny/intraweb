export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireManagementAccess } from "@/lib/portal-access";

export default async function ManagePeoplePage() {
  await requireManagementAccess("people");
  return (
    <ShellPage
      title="Správa lidí"
      description="Editorský přehled adresáře."
      emptyTitle="Žádné záznamy"
      emptyDescription="Zatím tu nejsou žádné záznamy ke správě."
    />
  );
}
