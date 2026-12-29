export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { ArticleEditorForm } from "@/features/news/ArticleEditorForm";
import { getManagedArticle } from "@/features/news/article-service";
import { canMarkMandatoryArticle, hasEditorPermission } from "@/lib/permissions";

export default async function EditArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireManagementAccess("news");
  const { id } = await params;
  const article = await getManagedArticle(user, id);
  if (!article) {
    notFound();
  }
  return (
    <div>
      <PageHeader title="Upravit článek" description="Úprava publikovaného povinného článku může zvýšit verzi a vyžádat nové potvrzení." />
      <ArticleEditorForm
        articleId={article.id}
        canPublish={user.role === "ADMIN" || hasEditorPermission(user, "news", "canPublish")}
        canMarkMandatory={canMarkMandatoryArticle(user)}
      />
    </div>
  );
}
