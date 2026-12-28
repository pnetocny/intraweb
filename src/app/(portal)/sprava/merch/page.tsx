export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireManagementAccess } from "@/lib/portal-access";

export default async function ManageMerchPage() {
  await requireManagementAccess("merch");
  return (
    <ShellPage
      title="Správa merche"
      description="Sklad, kredity a objednávky."
      emptyTitle="Žádné položky"
      emptyDescription="Zatím tu nejsou žádné merch položky ke správě."
    />
  );
}
