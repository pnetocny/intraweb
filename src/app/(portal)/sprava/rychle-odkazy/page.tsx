export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { QuickLinksAdmin } from "@/features/admin/QuickLinksAdmin";
import { listGlobalQuickLinksAdmin } from "@/features/dashboard/quick-link-service";
import { requireQuickLinksManagement } from "@/lib/portal-access";

export default async function ManageQuickLinksPage() {
  await requireQuickLinksManagement();
  const links = await listGlobalQuickLinksAdmin();

  return (
    <div>
      <PageHeader
        title="Rychlé odkazy"
        description="Firemní odkazy na nástěnce. Vynucené odkazy uživatel neskryje. Cílová skupina omezí, kdo odkaz uvidí."
      />
      <QuickLinksAdmin
        initial={links.map((link) => ({
          id: link.id,
          title: link.title,
          url: link.url,
          icon: link.icon,
          isForced: link.isForced,
          sortOrder: link.sortOrder,
          groupIds: link.groupIds,
        }))}
      />
    </div>
  );
}
