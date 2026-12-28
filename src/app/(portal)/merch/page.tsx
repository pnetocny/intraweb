export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";

export default async function MerchPage() {
  await requirePortalUser();
  await requireEnabledModule("merch");
  return (
    <ShellPage
      title="Merch"
      description="Katalog merch produktů."
      emptyTitle="Katalog je prázdný"
      emptyDescription="Zatím tu nejsou žádné produkty, které byste mohli zobrazit."
    />
  );
}
