export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { ArticleEditorForm } from "@/features/news/ArticleEditorForm";
import { getManagedArticle } from "@/features/news/article-service";
import { parseCoverMediaId } from "@/features/dashboard/article-cover";
import { canMarkMandatoryArticle, hasEditorPermission } from "@/lib/permissions";
import { getMaxMediaUploadMb, getMaxVideoUploadMb } from "@/lib/media-uploads";

export default async function EditArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireManagementAccess("news");
  const { id } = await params;
  const article = await getManagedArticle(user, id);
  if (!article) {
    notFound();
  }
  const parsedCover = parseCoverMediaId(article.coverPath ?? null);
  return (
    <div>
      <PageHeader title="Upravit článek" description="Úprava publikovaného povinného článku může zvýšit verzi a vyžádat nové potvrzení." />
      <ArticleEditorForm
        key={article.id}
        articleId={article.id}
        initialCoverMediaId={parsedCover.ok ? parsedCover.mediaId : null}
        initialCoverVideoMediaId={article.coverVideoMediaId ?? null}
        initialCoverVideoDurationSeconds={article.coverVideoDurationSeconds ?? null}
        canPublish={user.role === "ADMIN" || hasEditorPermission(user, "news", "canPublish")}
        canMarkMandatory={canMarkMandatoryArticle(user)}
        maxMediaUploadMb={getMaxMediaUploadMb()}
        maxVideoUploadMb={getMaxVideoUploadMb()}
      />
    </div>
  );
}
