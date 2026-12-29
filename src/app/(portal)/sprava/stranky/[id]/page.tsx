export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { PageEditorForm } from "@/features/pages/PageEditorForm";
import { getManagedPage } from "@/features/pages/page-service";
import { hasEditorPermission } from "@/lib/permissions";

export default async function EditStaticPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireManagementAccess("pages");
  const { id } = await params;
  const page = await getManagedPage(user, id);
  if (!page) {
    notFound();
  }
  return (
    <div>
      <PageHeader title="Upravit stránku" description="Úprava statické stránky dostupné na /stranky/[slug]." />
      <PageEditorForm
        pageId={page.id}
        canPublish={user.role === "ADMIN" || hasEditorPermission(user, "pages", "canPublish")}
      />
    </div>
  );
}
