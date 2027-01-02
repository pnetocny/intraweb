export const instant = false;

import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { requireManagementAccess } from "@/lib/portal-access";
import { listManagedArticles } from "@/features/news/article-service";
import { listManagedPolls } from "@/features/polls/poll-service";
import { hasEditorPermission } from "@/lib/permissions";
import { countManagedTrash } from "@/features/admin/trash-service";
import { canExportManagedContent } from "@/features/admin/content-csv";
import { ManageStatusTabs } from "@/features/admin/ManageStatusTabs";
import { ManageBulkBoard, type ManageBulkItem } from "@/features/admin/ManageBulkBoard";
import { ContentFilterBar } from "@/features/taxonomy/ContentFilterBar";
import {
  countManageTabs,
  filterManagedByTab,
  MANAGE_SORT_OPTIONS,
  matchesQuery,
  parseManageListQuery,
  sortManagedItems,
} from "@/features/admin/manage-list";
import { formatPragueDateTime } from "@/lib/prague-time";
import { UNCATEGORIZED_CATEGORY_LABEL, UNCATEGORIZED_CATEGORY_VALUE } from "@/lib/content-query";
import { prisma } from "@/lib/db";

export default async function ManageNewsPage({
  searchParams,
}: {
  searchParams: Promise<{
    stav?: string | string[];
    kos?: string | string[];
    q?: string | string[];
    kategorie?: string | string[];
    tag?: string | string[];
    povinne?: string | string[];
    ankety?: string | string[];
    razeni?: string | string[];
  }>;
}) {
  const user = await requireManagementAccess("news");
  const query = parseManageListQuery(await searchParams);
  const [activeArticles, trashArticles, articleTrashCount, activePolls, trashPolls, pollTrashCount, categories, tags] =
    await Promise.all([
      listManagedArticles(user),
      query.trash ? listManagedArticles(user, { trash: true }) : Promise.resolve([]),
      countManagedTrash({ user, entityType: "ARTICLE" }),
      listManagedPolls(user),
      query.trash ? listManagedPolls(user, { trash: true }) : Promise.resolve([]),
      countManagedTrash({ user, entityType: "POLL" }),
      prisma.category.findMany({
        orderBy: { sortOrder: "asc" },
        select: { id: true, slug: true, name: true, isActive: true },
      }),
      prisma.tag.findMany({
        where: { articles: { some: {} } },
        orderBy: { name: "asc" },
        select: { slug: true, name: true },
      }),
    ]);

  const articleSource = query.trash ? trashArticles : activeArticles;
  const pollSource = query.trash ? trashPolls : activePolls;

  const filteredArticles = query.pollsOnly
    ? []
    : filterManagedByTab(articleSource, query.trash ? "vse" : query.tab).filter((article) => {
        if (query.categorySlug === UNCATEGORIZED_CATEGORY_VALUE) {
          if (article.category !== null) {
            return false;
          }
        } else if (query.categorySlug && article.category?.slug !== query.categorySlug) {
          return false;
        }
        if (
          query.tagSlugs.length > 0 &&
          !query.tagSlugs.every((slug) => article.tags.some((row) => row.tag.slug === slug))
        ) {
          return false;
        }
        if (query.mandatoryOnly && !article.isMandatory) {
          return false;
        }
        return matchesQuery(`${article.title} ${article.perex}`, query.query);
      });

  const filteredPolls =
    !query.pollsOnly && (query.mandatoryOnly || query.tagSlugs.length > 0)
      ? []
      : filterManagedByTab(pollSource, query.trash ? "vse" : query.tab).filter((poll) => {
          if (query.categorySlug === UNCATEGORIZED_CATEGORY_VALUE) {
            if (poll.category !== null) {
              return false;
            }
          } else if (query.categorySlug && poll.category?.slug !== query.categorySlug) {
            return false;
          }
          return matchesQuery(`${poll.title} ${poll.description ?? ""}`, query.query);
        });

  type UnifiedManageEntry = {
    title: string;
    updatedAt: Date;
    publishedAt: Date | null;
    createdAt: Date;
    boardItem: ManageBulkItem;
  };

  const canCreate = user.role === "ADMIN" || hasEditorPermission(user, "news", "canCreate");
  const canEdit = user.role === "ADMIN" || hasEditorPermission(user, "news", "canEdit");
  const canPublish = user.role === "ADMIN" || hasEditorPermission(user, "news", "canPublish");
  const canDelete = user.role === "ADMIN" || hasEditorPermission(user, "news", "canDelete");
  const canExport = canExportManagedContent(user, "news");

  const combinedEntries: UnifiedManageEntry[] = [
    ...filteredArticles.map((article) => ({
      title: article.title,
      updatedAt: article.updatedAt,
      publishedAt: article.publishedAt,
      createdAt: article.createdAt,
      boardItem: {
        id: article.id,
        itemEntityType: "ARTICLE" as const,
        title: article.title,
        meta: article.category?.name ?? UNCATEGORIZED_CATEGORY_LABEL,
        href: `/sprava/aktuality/${article.id}`,
        status: article.status,
        deleted: query.trash,
        mandatoryLabel: article.isMandatory ? `Povinné (v${article.version})` : undefined,
        createdAt: article.createdAt.toISOString(),
        publishedAt: article.publishedAt ? article.publishedAt.toISOString() : null,
        archivedAt: article.archivedAt ? article.archivedAt.toISOString() : null,
        deletedAt: article.deletedAt ? article.deletedAt.toISOString() : null,
      },
    })),
    ...filteredPolls.map((poll) => {
      const pollBadges: string[] = [];
      if (poll.isClosed) {
        pollBadges.push("Uzavřená");
      }
      if (poll.isAnonymous) {
        pollBadges.push("Anonymní");
      }
      if (poll.isMultipleChoice) {
        pollBadges.push("Více možností");
      }
      const metaParts = [
        `${poll.options.length} možností`,
        `${poll.totalVoters} hlasujících`,
        poll.category?.name ?? null,
        poll.closesAt ? `uzavření ${formatPragueDateTime(poll.closesAt)}` : null,
      ].filter(Boolean);

      return {
        title: poll.title,
        updatedAt: poll.updatedAt,
        publishedAt: poll.publishedAt,
        createdAt: poll.createdAt,
        boardItem: {
          id: poll.id,
          itemEntityType: "POLL" as const,
          isPoll: true,
          pollBadges,
          canClosePoll: poll.status === "PUBLISHED" && !poll.isClosed,
          pollExportHref: poll.canViewResults ? `/api/v1/polls/${poll.id}/export` : undefined,
          editLabel: canEdit ? "Výsledky / Upravit" : "Výsledky",
          title: poll.title,
          meta: metaParts.join(" · "),
          href: `/sprava/ankety/${poll.id}`,
          status: poll.status,
          deleted: query.trash,
          createdAt: poll.createdAt.toISOString(),
          publishedAt: poll.publishedAt ? poll.publishedAt.toISOString() : null,
          archivedAt: poll.archivedAt ? poll.archivedAt.toISOString() : null,
          deletedAt: poll.deletedAt ? poll.deletedAt.toISOString() : null,
        },
      };
    }),
  ];

  const sortedItems = sortManagedItems(combinedEntries, query.sort).map((entry) => entry.boardItem);
  const tabCounts = countManageTabs(
    [...activeArticles, ...activePolls],
    articleTrashCount + pollTrashCount,
  );

  return (
    <div>
      <PageHeader
        title="Správa aktualit"
        description="Editorský přehled aktualit, anket, konceptů a povinného čtení."
        actions={
          canCreate ? (
            <div className="flex flex-wrap gap-2">
              <Link href="/sprava/aktuality/nova" className={buttonVariants({ variant: "default" })}>
                + Nový článek
              </Link>
              <Link href="/sprava/ankety/nova" className={buttonVariants({ variant: "outline" })}>
                + Nová anketa
              </Link>
            </div>
          ) : undefined
        }
      />
      <ManageStatusTabs baseHref="/sprava/aktuality" active={query.tab} counts={tabCounts} />
      <Suspense fallback={null}>
        <ContentFilterBar
          searchPlaceholder="Hledat v aktualitách a anketách"
          categories={categories.map((category) => ({ value: category.slug, label: category.name }))}
          tags={tags.map((tag) => ({ value: tag.slug, label: tag.name }))}
          extraSelects={[{ name: "razeni", label: "Řazení", options: MANAGE_SORT_OPTIONS }]}
          showMandatoryToggle
          mandatoryLabel="Jen povinné"
          showPollsToggle
          pollsLabel="Jen ankety"
        />
      </Suspense>
      <ManageBulkBoard
        module="articles"
        entityType="ARTICLE"
        trash={query.trash}
        canEdit={canEdit}
        canDelete={canDelete}
        canPublish={canPublish}
        canExport={canExport}
        isAdmin={user.role === "ADMIN"}
        categories={categories
          .filter((category) => category.isActive)
          .map((category) => ({ id: category.id, name: category.name }))}
        items={sortedItems}
      />
    </div>
  );
}
