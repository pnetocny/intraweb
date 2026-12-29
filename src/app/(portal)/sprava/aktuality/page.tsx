export const instant = false;

import Link from "next/link";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { listManagedArticles } from "@/features/news/article-service";
import { listManagedPages } from "@/features/pages/page-service";
import { hasEditorPermission } from "@/lib/permissions";
import { firstSearchParam } from "@/lib/content-query";
import { countManagedTrash } from "@/features/admin/trash-service";
import { canExportManagedContent } from "@/features/admin/content-csv";
import { ManageTrashTabs } from "@/features/admin/ManageTrashTabs";
import { ManageBulkBoard } from "@/features/admin/ManageBulkBoard";
import { ManageSimpleTrashList } from "@/features/admin/ManageSimpleTrashList";

export default async function ManageNewsPage({
  searchParams,
}: {
  searchParams: Promise<{ kos?: string | string[] }>;
}) {
  const user = await requireManagementAccess("news");
  const params = await searchParams;
  const trash = firstSearchParam(params.kos) === "1";
  const [articles, pages, articleTrashCount, pageTrashCount] = await Promise.all([
    listManagedArticles(user, { trash }),
    listManagedPages(user, { trash }),
    countManagedTrash({ user, entityType: "ARTICLE" }),
    countManagedTrash({ user, entityType: "PAGE" }),
  ]);
  const canCreate = user.role === "ADMIN" || hasEditorPermission(user, "news", "canCreate");
  const canEdit = user.role === "ADMIN" || hasEditorPermission(user, "news", "canEdit");
  const canDelete = user.role === "ADMIN" || hasEditorPermission(user, "news", "canDelete");
  const canExport = canExportManagedContent(user, "news");
  const exportHref = trash ? "/api/v1/articles/export?kos=1" : "/api/v1/articles/export";

  return (
    <div>
      <PageHeader title="Správa aktualit" description="Editorský přehled aktualit a statických stránek." />
      <ManageTrashTabs
        activeHref="/sprava/aktuality"
        trashHref="/sprava/aktuality?kos=1"
        trash={trash}
        trashCount={articleTrashCount + pageTrashCount}
      />
      <div className="mb-4 flex flex-wrap gap-3">
        {canCreate && !trash ? (
          <>
            <Link href="/sprava/aktuality/nova" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
              Nový článek
            </Link>
            <Link href="/sprava/stranky/nova" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
              Nová stránka
            </Link>
          </>
        ) : null}
        {canExport ? (
          <a href={exportHref} className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
            Exportovat CSV
          </a>
        ) : null}
      </div>
      <ManageBulkBoard
        module="articles"
        entityType="ARTICLE"
        trash={trash}
        canEdit={canEdit}
        canDelete={canDelete}
        isAdmin={user.role === "ADMIN"}
        items={articles.map((article) => ({
          id: article.id,
          title: article.title,
          meta: `${article.status} · ${article.category.name}`,
          href: `/sprava/aktuality/${article.id}`,
        }))}
      />
      <h2 className="mb-3 mt-8 text-[length:18px] font-semibold">Statické stránky</h2>
      <ManageSimpleTrashList
        entityType="PAGE"
        trash={trash}
        canDelete={canDelete}
        isAdmin={user.role === "ADMIN"}
        emptyTitle={trash ? "Koš stránek je prázdný" : "Žádné stránky"}
        emptyDescription={trash ? "V koši teď nejsou žádné statické stránky." : "Zatím tu nejsou žádné statické stránky."}
        items={pages.map((page) => ({
          id: page.id,
          title: page.title,
          status: page.status,
          href: `/sprava/stranky/${page.id}`,
        }))}
      />
    </div>
  );
}
