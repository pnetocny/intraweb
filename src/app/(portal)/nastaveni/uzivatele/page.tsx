export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { UsersAdmin } from "@/features/admin/UsersAdmin";
import { listManagedUsers } from "@/features/admin/users-service";
import { requireSettingsAdmin } from "@/lib/portal-access";

export default async function UsersSettingsPage() {
  await requireSettingsAdmin();
  const data = await listManagedUsers();
  return (
    <div>
      <PageHeader
        title="Uživatelé a oprávnění"
        description="Úprava firemních údajů, nadřízeného, organizačních skupin a matice oprávnění editorů podle modulů."
      />
      <UsersAdmin
        users={data.users}
        groups={data.groups}
        managers={data.managers}
        adGroupsLocked={data.adGroupsLocked}
      />
    </div>
  );
}
