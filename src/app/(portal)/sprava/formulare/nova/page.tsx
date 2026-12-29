export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { FormEditorForm } from "@/features/forms/FormEditorForm";
import { listAssignableUsers } from "@/features/forms/form-results";
import { hasEditorPermission } from "@/lib/permissions";

export default async function NewFormPage() {
  const user = await requireManagementAccess("forms");
  if (user.role !== "ADMIN" && !hasEditorPermission(user, "forms", "canCreate")) {
    notFound();
  }
  const assignableUsers = await listAssignableUsers();
  return (
    <div>
      <PageHeader title="Nový formulář" description="Sestavte formulář, průzkum nebo interní žádost včetně workflow." />
      <FormEditorForm
        canPublish={user.role === "ADMIN" || hasEditorPermission(user, "forms", "canPublish")}
        assignableUsers={assignableUsers}
      />
    </div>
  );
}
