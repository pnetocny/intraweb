export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireManagementAccess } from "@/lib/portal-access";

export default async function ManageNewsPage() {
  await requireManagementAccess("news");
  return (
    <ShellPage
      title="Správa aktualit"
      description="Editorský přehled aktualit."
      emptyTitle="Žádné koncepty"
      emptyDescription="Zatím tu nejsou žádné články ke správě v tomto přehledu."
    />
  );
}
