export const instant = false;

import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listReaderArticles } from "@/features/news/article-service";

export default async function NewsPage() {
  const user = await requirePortalUser();
  await requireEnabledModule("news");
  const visible = await listReaderArticles(user);

  return (
    <div>
      <PageHeader title="Aktuality" description="Přehled publikovaných aktualit ve vaší audience." />
      {visible.length === 0 ? (
        <EmptyState
          title="Žádné aktuality"
          description="V tuto chvíli tu nejsou žádné aktuality, které byste mohli zobrazit."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((article) => (
            <li key={article.id}>
              <Link
                href={`/aktuality/${article.slug}`}
                className="block rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3 hover:bg-[var(--surface-muted)]"
              >
                <p className="text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">{article.title}</p>
                <p className="mt-1 text-[length:14px] leading-5 text-[var(--text-muted)]">{article.perex}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
