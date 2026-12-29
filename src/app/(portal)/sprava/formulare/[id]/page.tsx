export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { FormEditorForm } from "@/features/forms/FormEditorForm";
import { getManagedForm } from "@/features/forms/form-service";
import { listAssignableUsers } from "@/features/forms/form-results";
import { hasEditorPermission } from "@/lib/permissions";
import { emptyFormBody, parseFormBody } from "@/lib/blocknote-content";
import { parseWorkflowConfig } from "@/features/forms/form-schema";

export default async function EditFormPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireManagementAccess("forms");
  const { id } = await params;
  const form = await getManagedForm(user, id);
  if (!form) {
    notFound();
  }
  const body = parseFormBody(form.body) ?? emptyFormBody();
  const assignableUsers = await listAssignableUsers();
  return (
    <div>
      <PageHeader title="Upravit formulář" description="Úprava polí, cílení a workflow zpracování odpovědí." />
      <FormEditorForm
        canPublish={user.role === "ADMIN" || hasEditorPermission(user, "forms", "canPublish")}
        assignableUsers={assignableUsers}
        initial={{
          id: form.id,
          title: form.title,
          blocks: body.blocks,
          fields: body.fields,
          groupIds: form.groupIds,
          workflowConfig: parseWorkflowConfig(form.workflowConfig),
        }}
      />
    </div>
  );
}
