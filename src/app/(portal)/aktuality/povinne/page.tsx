export const instant = false;

import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listReaderArticles } from "@/features/news/article-service";
import { listPendingMandatoryArticles } from "@/features/news/mandatory-service";

export default async function MandatoryNewsPage() {
  const user = await requirePortalUser();
  await requireEnabledModule("news");
  const [articles, pending] = await Promise.all([
    listReaderArticles(user, { mandatoryOnly: true }),
    listPendingMandatoryArticles(user),
  ]);
  const pendingIds = new Set(pending.map((article) => article.id));

  return (
    <div>
      <PageHeader title="Povinné k přečtení" description="Články, které musíte potvrdit." />
      {articles.length === 0 ? (
        <EmptyState title="Nic k potvrzení" description="Nemáte žádné povinné aktuality ve své audience." />
      ) : (
        <ul className="flex flex-col gap-3">
          {articles.map((article) => (
            <li key={article.id}>
              <Link
                href={`/aktuality/${article.slug}`}
                className="block rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3"
              >
                <p className="font-semibold text-[var(--text-primary)]">{article.title}</p>
                <p className="text-[length:14px] text-[var(--text-muted)]">
                  {pendingIds.has(article.id) ? "Čeká na potvrzení" : "Potvrzeno"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
