export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";

export default async function DocumentsPage() {
  await requirePortalUser();
  await requireEnabledModule("documents");
  return (
    <ShellPage
      title="Dokumenty"
      description="Knihovna dokumentů a formulářů."
      emptyTitle="Knihovna je prázdná"
      emptyDescription="Zatím tu nejsou žádné dokumenty, které byste mohli zobrazit."
    />
  );
}
