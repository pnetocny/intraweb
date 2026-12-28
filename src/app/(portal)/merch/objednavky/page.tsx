export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";

export default async function MerchOrdersPage() {
  await requirePortalUser();
  await requireEnabledModule("merch");
  return (
    <ShellPage
      title="Moje objednávky"
      description="Přehled vašich merch objednávek."
      emptyTitle="Žádné objednávky"
      emptyDescription="Zatím jste nevytvořili žádnou objednávku."
    />
  );
}
