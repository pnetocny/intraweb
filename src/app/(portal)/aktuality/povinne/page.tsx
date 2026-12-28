export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";

export default async function MandatoryNewsPage() {
  await requirePortalUser();
  await requireEnabledModule("news");
  return (
    <ShellPage
      title="Povinné k přečtení"
      description="Články, které musíte potvrdit."
      emptyTitle="Nic k potvrzení"
      emptyDescription="Nemáte žádné nepřečtené povinné aktuality."
    />
  );
}
