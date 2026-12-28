export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireManagementAccess } from "@/lib/portal-access";

export default async function ManageDocumentsPage() {
  await requireManagementAccess("documents");
  return (
    <ShellPage
      title="Správa dokumentů"
      description="Editorský přehled dokumentů a formulářů."
      emptyTitle="Žádné dokumenty ke správě"
      emptyDescription="Zatím tu nejsou žádné dokumenty v editorském přehledu."
    />
  );
}
