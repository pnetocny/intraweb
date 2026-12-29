export const instant = false;

import { Suspense } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listReaderArticles } from "@/features/news/article-service";
import { parseTagSlugs, tagFilterSearchParams } from "@/lib/tag-query";
import { TagChip, TagFilterBar } from "@/features/taxonomy/TagFilterBar";
import { prisma } from "@/lib/db";

export default async function NewsPage({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string | string[] }>;
}) {
  const user = await requirePortalUser();
  await requireEnabledModule("news");
  const params = await searchParams;
  const tagSlugs = parseTagSlugs(params.tag);
  const [visible, tags] = await Promise.all([
    listReaderArticles(user, { tagSlugs }),
    prisma.tag.findMany({
      where: { articles: { some: { article: { deletedAt: null, status: "PUBLISHED" } } } },
      orderBy: { name: "asc" },
      select: { slug: true, name: true },
    }),
  ]);

  return (
    <div>
      <PageHeader title="Aktuality" description="Přehled publikovaných aktualit ve vaší audience." />
      <Suspense fallback={null}>
        <TagFilterBar tags={tags} selected={tagSlugs} />
      </Suspense>
      {visible.length === 0 ? (
        <EmptyState
          title="Žádné aktuality"
          description={
            tagSlugs.length > 0
              ? "Pro vybrané štítky tu nejsou žádné aktuality, které byste mohli zobrazit."
              : "V tuto chvíli tu nejsou žádné aktuality, které byste mohli zobrazit."
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((article) => (
            <li
              key={article.id}
              className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3"
            >
              <Link href={`/aktuality/${article.slug}`} className="block hover:underline">
                <p className="text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">{article.title}</p>
                <p className="mt-1 text-[length:14px] leading-5 text-[var(--text-muted)]">{article.perex}</p>
              </Link>
              {article.tags.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {article.tags.map((row) => (
                    <TagChip
                      key={row.tag.id}
                      href={`/aktuality${tagFilterSearchParams([row.tag.slug])}`}
                      name={row.tag.name}
                    />
                  ))}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
