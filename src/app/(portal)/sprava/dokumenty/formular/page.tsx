export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { FormEditorForm } from "@/features/forms/FormEditorForm";
import { hasEditorPermission } from "@/lib/permissions";

export default async function NewFormPage() {
  const user = await requireManagementAccess("documents");
  if (user.role !== "ADMIN" && !hasEditorPermission(user, "documents", "canCreate")) {
    notFound();
  }
  return (
    <div>
      <PageHeader title="Nový formulář" description="Jednoduchý formulář s textem, zaškrtávátkem a výběrem." />
      <FormEditorForm canPublish={user.role === "ADMIN" || hasEditorPermission(user, "documents", "canPublish")} />
    </div>
  );
}
