export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";

export default async function OrganizationPage() {
  await requirePortalUser();
  await requireEnabledModule("people");
  return (
    <ShellPage
      title="Organizace"
      description="Organizační struktura."
      emptyTitle="Struktura není k dispozici"
      emptyDescription="Organizační schéma zatím neobsahuje žádné záznamy."
    />
  );
}
