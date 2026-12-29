export const instant = false;

import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { listManagedArticles } from "@/features/news/article-service";
import { listManagedPages } from "@/features/pages/page-service";
import { hasEditorPermission } from "@/lib/permissions";

export default async function ManageNewsPage() {
  const user = await requireManagementAccess("news");
  const [articles, pages] = await Promise.all([listManagedArticles(user), listManagedPages(user)]);
  const canCreate = user.role === "ADMIN" || hasEditorPermission(user, "news", "canCreate");

  return (
    <div>
      <PageHeader title="Správa aktualit" description="Editorský přehled aktualit a statických stránek." />
      {canCreate ? (
        <div className="mb-4 flex flex-wrap gap-3">
          <Link href="/sprava/aktuality/nova" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
            Nový článek
          </Link>
          <Link href="/sprava/stranky/nova" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
            Nová stránka
          </Link>
        </div>
      ) : null}
      {articles.length === 0 ? (
        <EmptyState title="Žádné články" description="Zatím tu nejsou žádné články ke správě." />
      ) : (
        <ul className="mb-8 flex flex-col gap-2">
          {articles.map((article) => (
            <li key={article.id}>
              <Link href={`/sprava/aktuality/${article.id}`} className="block rounded-[var(--radius)] border border-[var(--border)] px-4 py-3">
                <span className="font-semibold">{article.title}</span>
                <span className="ml-2 text-[length:12px] text-[var(--text-muted)]">{article.status}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <h2 className="mb-3 text-[length:18px] font-semibold">Statické stránky</h2>
      {pages.length === 0 ? (
        <EmptyState title="Žádné stránky" description="Zatím tu nejsou žádné statické stránky." />
      ) : (
        <ul className="flex flex-col gap-2">
          {pages.map((page) => (
            <li key={page.id}>
              <Link href={`/sprava/stranky/${page.id}`} className="block rounded-[var(--radius)] border border-[var(--border)] px-4 py-3">
                <span className="font-semibold">{page.title}</span>
                <span className="ml-2 text-[length:12px] text-[var(--text-muted)]">{page.status}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
