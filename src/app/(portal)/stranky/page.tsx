export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requirePortalUser } from "@/lib/portal-access";

export default async function PagesIndexPage() {
  await requirePortalUser();
  return (
    <ShellPage
      title="Stránky"
      description="Statické stránky intrawebu."
      emptyTitle="Žádné stránky"
      emptyDescription="Zatím tu nejsou žádné publikované stránky ve vaší audience."
    />
  );
}
