export const instant = false;

import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { prisma } from "@/lib/db";
import { canAccessContent, type AccessGroup } from "@/lib/permissions";

export default async function NewsPage() {
  const user = await requirePortalUser();
  await requireEnabledModule("news");

  const articles = await prisma.article.findMany({
    where: { deletedAt: null, status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    select: { id: true, title: true, slug: true, perex: true, isMandatory: true },
  });
  const audiences = await prisma.contentAudience.findMany({
    where: { entityType: "ARTICLE", entityId: { in: articles.map((article) => article.id) } },
    include: { group: true },
  });

  const visible = articles.filter((article) => {
    const targetGroups: AccessGroup[] = audiences
      .filter((row) => row.entityId === article.id)
      .map((row) => ({
        category: row.group.category,
        code: row.group.code,
        isActive: row.group.isActive,
      }));
    return (
      canAccessContent({
        user,
        targetGroups,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }) === "ALLOW"
    );
  });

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
