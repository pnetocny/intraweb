export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { ArticleEditorForm } from "@/features/news/ArticleEditorForm";
import { canMarkMandatoryArticle, hasEditorPermission } from "@/lib/permissions";
import { getMaxMediaUploadMb, getMaxVideoUploadMb } from "@/lib/media-uploads";
import { notFound } from "next/navigation";

export default async function NewArticlePage() {
  const user = await requireManagementAccess("news");
  if (user.role !== "ADMIN" && !hasEditorPermission(user, "news", "canCreate")) {
    notFound();
  }
  return (
    <div>
      <PageHeader title="Nový článek" description="Vytvořte koncept aktuality. Publikovat smí jen editor s právem publikace." />
      <ArticleEditorForm
        key="create"
        canPublish={user.role === "ADMIN" || hasEditorPermission(user, "news", "canPublish")}
        canMarkMandatory={canMarkMandatoryArticle(user)}
        maxMediaUploadMb={getMaxMediaUploadMb()}
        maxVideoUploadMb={getMaxVideoUploadMb()}
      />
    </div>
  );
}
