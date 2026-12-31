export const instant = false;

import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionHeroBanner } from "@/components/shared/SectionHeroBanner";
import { requirePortalUser } from "@/lib/portal-access";
import { listReaderPages } from "@/features/pages/page-service";
import { PagesDirectory } from "@/features/pages/PagesDirectory";

export default async function PagesIndexPage() {
  const user = await requirePortalUser();
  const pages = await listReaderPages(user);

  return (
    <div className="min-w-0">
      <SectionHeroBanner sectionKey="pages" />
      <PageHeader
        title="Stránky"
        description="Rozcestník firemních témat: benefity, značka, pobočky a archiv akcí."
      />
      {pages.length === 0 ? (
        <EmptyState title="Žádné stránky" description="Zatím tu nejsou žádné publikované stránky ve vaší audience." />
      ) : (
        <PagesDirectory pages={pages} />
      )}
    </div>
  );
}
