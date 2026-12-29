export const instant = false;

import { Suspense } from "react";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listReaderArticles } from "@/features/news/article-service";
import { listPendingMandatoryArticles } from "@/features/news/mandatory-service";
import { resolveArticleCoverSrc } from "@/features/dashboard/article-cover";
import { FeaturedNewsCard, NewsCardGrid, NewsList, type NewsCardArticle } from "@/features/news/NewsArticleCards";
import { ContentFilterBar } from "@/features/taxonomy/ContentFilterBar";
import { firstSearchParam } from "@/lib/content-query";
import { parseTagSlugs } from "@/lib/tag-query";
import { prisma } from "@/lib/db";

export default async function NewsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tag?: string | string[];
    q?: string | string[];
    kategorie?: string | string[];
    zobrazeni?: string | string[];
    povinne?: string | string[];
  }>;
}) {
  const user = await requirePortalUser();
  await requireEnabledModule("news");
  const params = await searchParams;
  const tagSlugs = parseTagSlugs(params.tag);
  const query = firstSearchParam(params.q);
  const categorySlug = firstSearchParam(params.kategorie);
  const view = firstSearchParam(params.zobrazeni) === "seznam" ? "seznam" : "karty";
  const mandatoryOnly = firstSearchParam(params.povinne) === "1";
  const [visible, pending, tags, categories] = await Promise.all([
    listReaderArticles(user, { tagSlugs, mandatoryOnly }),
    listPendingMandatoryArticles(user),
    prisma.tag.findMany({
      where: { articles: { some: { article: { deletedAt: null, status: "PUBLISHED" } } } },
      orderBy: { name: "asc" },
      select: { slug: true, name: true },
    }),
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { slug: true, name: true },
    }),
  ]);
  const pendingIds = new Set(pending.map((article) => article.id));

  const queryLower = query.toLocaleLowerCase("cs-CZ");
  const filtered = visible.filter((article) => {
    if (categorySlug && article.category.slug !== categorySlug) {
      return false;
    }
    if (!queryLower) {
      return true;
    }
    return (
      article.title.toLocaleLowerCase("cs-CZ").includes(queryLower) ||
      article.perex.toLocaleLowerCase("cs-CZ").includes(queryLower)
    );
  });

  const coverRows =
    filtered.length === 0
      ? []
      : await prisma.article.findMany({
          where: { id: { in: filtered.map((article) => article.id) } },
          select: { id: true, coverPath: true, body: true },
        });
  const covers = new Map(coverRows.map((row) => [row.id, resolveArticleCoverSrc(row)]));
  const cards: NewsCardArticle[] = filtered.map((article) => ({
    id: article.id,
    slug: article.slug,
    title: article.title,
    perex: article.perex,
    isMandatory: article.isMandatory,
    mandatoryState: article.isMandatory ? (pendingIds.has(article.id) ? "unread" : "read") : null,
    publishedAt: article.publishedAt,
    updatedAt: article.updatedAt,
    categorySlug: article.category.slug,
    categoryName: article.category.name,
    tags: article.tags.map((row) => row.tag),
    coverSrc: covers.get(article.id) ?? null,
  }));

  const hasContentFilter = Boolean(query || categorySlug || tagSlugs.length > 0 || mandatoryOnly);
  const featured = !hasContentFilter && view === "karty" ? (cards[0] ?? null) : null;
  const rest = featured ? cards.slice(1) : cards;

  return (
    <div className="min-w-0">
      <PageHeader title="Aktuality" description="Novinky, akce a povinná sdělení ve vaší audience." />
      <Suspense fallback={null}>
        <ContentFilterBar
          searchPlaceholder="Hledat v aktualitách"
          categories={categories.map((category) => ({ value: category.slug, label: category.name }))}
          tags={tags.map((tag) => ({ value: tag.slug, label: tag.name }))}
          showViewToggle
          showMandatoryToggle
        />
      </Suspense>
      {cards.length === 0 ? (
        <EmptyState
          title="Žádné aktuality"
          description={
            hasContentFilter
              ? "Pro zadané filtry tu nejsou žádné aktuality, které byste mohli zobrazit."
              : "V tuto chvíli tu nejsou žádné aktuality, které byste mohli zobrazit."
          }
        />
      ) : (
        <>
          {featured ? <FeaturedNewsCard article={featured} /> : null}
          {rest.length > 0 ? view === "seznam" ? <NewsList articles={rest} /> : <NewsCardGrid articles={rest} /> : null}
        </>
      )}
    </div>
  );
}
