export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { QuickLinksAdmin } from "@/features/admin/QuickLinksAdmin";
import { listGlobalQuickLinksAdmin } from "@/features/dashboard/quick-link-service";
import { requireSettingsAdmin } from "@/lib/portal-access";

export default async function QuickLinksSettingsPage() {
  await requireSettingsAdmin();
  const links = await listGlobalQuickLinksAdmin();

  return (
    <div>
      <PageHeader
        title="Rychlé odkazy"
        description="Firemní odkazy na nástěnce. Vynucené odkazy uživatel neskryje. Cílení omezí, kdo odkaz uvidí."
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
