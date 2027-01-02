export const instant = false;

import { Suspense } from "react";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionHeroBanner } from "@/components/shared/SectionHeroBanner";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listReaderArticles, loadVideoDurationMap } from "@/features/news/article-service";
import { listPendingMandatoryArticles } from "@/features/news/mandatory-service";
import { listReaderPolls } from "@/features/polls/poll-service";
import { resolveArticleCoverSrc } from "@/features/dashboard/article-cover";
import {
  FeaturedNewsFeedItem,
  NewsFeedGrid,
  NewsFeedList,
  type NewsCardArticle,
  type NewsFeedItem,
} from "@/features/news/NewsArticleCards";
import { ContentFilterBar } from "@/features/taxonomy/ContentFilterBar";
import { firstSearchParam, UNCATEGORIZED_CATEGORY_VALUE } from "@/lib/content-query";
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
    ankety?: string | string[];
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
  const pollsOnly = firstSearchParam(params.ankety) === "1";
  const [visible, pending, tags, categories, allReaderPolls] = await Promise.all([
    pollsOnly ? Promise.resolve([]) : listReaderArticles(user, { tagSlugs, mandatoryOnly }),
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
    listReaderPolls(user, {
      categorySlug: categorySlug || undefined,
    }),
  ]);
  const pendingIds = new Set(pending.map((article) => article.id));

  const queryLower = query.toLocaleLowerCase("cs-CZ");
  const visiblePolls = allReaderPolls.filter((poll) => {
    if (!pollsOnly && (mandatoryOnly || tagSlugs.length > 0)) {
      return false;
    }
    if (!queryLower) {
      return true;
    }
    return (
      poll.title.toLocaleLowerCase("cs-CZ").includes(queryLower) ||
      (poll.description ?? "").toLocaleLowerCase("cs-CZ").includes(queryLower)
    );
  });
  const filtered = visible.filter((article) => {
    if (categorySlug === UNCATEGORIZED_CATEGORY_VALUE) {
      if (article.category !== null) {
        return false;
      }
    } else if (categorySlug && article.category?.slug !== categorySlug) {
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

  const [coverRows, videoDurations] = await Promise.all([
    filtered.length === 0
      ? Promise.resolve([])
      : prisma.article.findMany({
          where: { id: { in: filtered.map((article) => article.id) } },
          select: { id: true, coverPath: true, coverVideoMediaId: true, body: true },
        }),
    loadVideoDurationMap(filtered.map((article) => article.coverVideoMediaId)),
  ]);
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
    categorySlug: article.category?.slug ?? null,
    categoryName: article.category?.name ?? null,
    tags: article.tags.map((row) => row.tag),
    coverSrc: covers.get(article.id) ?? null,
    videoSrc: article.coverVideoMediaId ? `/api/v1/media/${article.coverVideoMediaId}` : null,
    videoDurationSeconds: article.coverVideoMediaId
      ? (videoDurations.get(article.coverVideoMediaId) ?? null)
      : null,
  }));

  const feedItems: NewsFeedItem[] = [
    ...cards.map((article) => ({
      kind: "article" as const,
      sortTime: (article.publishedAt ?? article.updatedAt).getTime(),
      article,
    })),
    ...visiblePolls.map((poll) => ({
      kind: "poll" as const,
      sortTime: new Date(poll.publishedAt ?? poll.updatedAt).getTime(),
      poll,
    })),
  ].sort((left, right) => right.sortTime - left.sortTime);

  const hasContentFilter = Boolean(query || categorySlug || tagSlugs.length > 0 || mandatoryOnly || pollsOnly);
  const featured = !hasContentFilter && view === "karty" ? (feedItems[0] ?? null) : null;
  const rest = featured ? feedItems.slice(1) : feedItems;

  return (
    <div className="min-w-0">
      <SectionHeroBanner sectionKey="news" />
      <PageHeader title="Aktuality" description="Novinky, ankety, akce a povinná sdělení ve vaší audience." />
      <Suspense fallback={null}>
        <ContentFilterBar
          searchPlaceholder="Hledat v aktualitách a anketách"
          categories={categories.map((category) => ({ value: category.slug, label: category.name }))}
          tags={tags.map((tag) => ({ value: tag.slug, label: tag.name }))}
          showViewToggle
          showMandatoryToggle
          mandatoryLabel="Jen povinné"
          showPollsToggle
          pollsLabel="Jen ankety"
        />
      </Suspense>
      {feedItems.length === 0 ? (
        <EmptyState
          title={pollsOnly ? "Žádné ankety" : "Žádné aktuality"}
          description={
            pollsOnly
              ? "V tuto chvíli tu nejsou žádné publikované ankety ve vaší audience."
              : hasContentFilter
                ? "Pro zadané filtry tu nejsou žádné aktuality ani ankety, které byste mohli zobrazit."
                : "V tuto chvíli tu nejsou žádné aktuality, které byste mohli zobrazit."
          }
        />
      ) : (
        <>
          {featured ? <FeaturedNewsFeedItem item={featured} /> : null}
          {rest.length > 0 ? view === "seznam" ? <NewsFeedList items={rest} /> : <NewsFeedGrid items={rest} /> : null}
        </>
      )}
    </div>
  );
}
