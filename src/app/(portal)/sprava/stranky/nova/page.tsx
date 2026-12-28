export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { PageEditorForm } from "@/features/pages/PageEditorForm";
import { hasEditorPermission } from "@/lib/permissions";

export default async function NewStaticPage() {
  const user = await requireManagementAccess("news");
  if (user.role !== "ADMIN" && !hasEditorPermission(user, "news", "canCreate")) {
    notFound();
  }
  return (
    <div>
      <PageHeader title="Nová stránka" description="Statická stránka mimo aktuality, dostupná na /stranky/[slug]." />
      <PageEditorForm canPublish={user.role === "ADMIN" || hasEditorPermission(user, "news", "canPublish")} />
    </div>
  );
}
