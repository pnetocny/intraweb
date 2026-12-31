export const instant = false;

import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { requireManagementAccess } from "@/lib/portal-access";
import { listManagedArticles } from "@/features/news/article-service";
import { hasEditorPermission } from "@/lib/permissions";
import { countManagedTrash } from "@/features/admin/trash-service";
import { canExportManagedContent } from "@/features/admin/content-csv";
import { ManageStatusTabs } from "@/features/admin/ManageStatusTabs";
import { ManageBulkBoard } from "@/features/admin/ManageBulkBoard";
import { ContentFilterBar } from "@/features/taxonomy/ContentFilterBar";
import {
  countManageTabs,
  filterManagedByTab,
  MANAGE_SORT_OPTIONS,
  matchesQuery,
  parseManageListQuery,
  sortManagedItems,
} from "@/features/admin/manage-list";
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
    razeni?: string | string[];
  }>;
}) {
  const user = await requireManagementAccess("news");
  const query = parseManageListQuery(await searchParams);
  const [active, trashItems, trashCount, categories, tags] = await Promise.all([
    listManagedArticles(user),
    query.trash ? listManagedArticles(user, { trash: true }) : Promise.resolve([]),
    countManagedTrash({ user, entityType: "ARTICLE" }),
    prisma.category.findMany({ orderBy: { sortOrder: "asc" }, select: { slug: true, name: true } }),
    prisma.tag.findMany({
      where: { articles: { some: {} } },
      orderBy: { name: "asc" },
      select: { slug: true, name: true },
    }),
  ]);
  const source = query.trash ? trashItems : active;
  const filtered = sortManagedItems(
    filterManagedByTab(source, query.trash ? "vse" : query.tab).filter((article) => {
      if (query.categorySlug && article.category.slug !== query.categorySlug) {
        return false;
      }
      if (query.tagSlugs.length > 0 && !query.tagSlugs.every((slug) => article.tags.some((row) => row.tag.slug === slug))) {
        return false;
      }
      if (query.mandatoryOnly && !article.isMandatory) {
        return false;
      }
      return matchesQuery(`${article.title} ${article.perex}`, query.query);
    }),
    query.sort,
  );
  const canCreate = user.role === "ADMIN" || hasEditorPermission(user, "news", "canCreate");
  const canEdit = user.role === "ADMIN" || hasEditorPermission(user, "news", "canEdit");
  const canPublish = user.role === "ADMIN" || hasEditorPermission(user, "news", "canPublish");
  const canDelete = user.role === "ADMIN" || hasEditorPermission(user, "news", "canDelete");
  const canExport = canExportManagedContent(user, "news");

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
      <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Sekce aktualit">
        <Link
          href="/sprava/aktuality"
          role="tab"
          aria-selected
          className="rounded-[var(--radius)] border border-[var(--brand-primary)] bg-[var(--surface-muted)] px-3 py-1.5 text-[length:14px] font-semibold text-[var(--brand-primary)]"
        >
          Články
        </Link>
        <Link
          href="/sprava/ankety"
          role="tab"
          aria-selected={false}
          className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-1.5 text-[length:14px] font-semibold text-[var(--text-primary)]"
        >
          Ankety
        </Link>
      </div>
      <ManageStatusTabs baseHref="/sprava/aktuality" active={query.tab} counts={countManageTabs(active, trashCount)} />
      <Suspense fallback={null}>
        <ContentFilterBar
          searchPlaceholder="Hledat v aktualitách"
          categories={categories.map((category) => ({ value: category.slug, label: category.name }))}
          tags={tags.map((tag) => ({ value: tag.slug, label: tag.name }))}
          extraSelects={[{ name: "razeni", label: "Řazení", options: MANAGE_SORT_OPTIONS }]}
          showMandatoryToggle
          mandatoryLabel="Jen povinné"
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
        items={filtered.map((article) => ({
          id: article.id,
          title: article.title,
          meta: article.category.name,
          href: `/sprava/aktuality/${article.id}`,
          status: article.status,
          deleted: query.trash,
          mandatoryLabel: article.isMandatory ? `Povinné (v${article.version})` : undefined,
          createdAt: article.createdAt.toISOString(),
          publishedAt: article.publishedAt ? article.publishedAt.toISOString() : null,
          archivedAt: article.archivedAt ? article.archivedAt.toISOString() : null,
          deletedAt: article.deletedAt ? article.deletedAt.toISOString() : null,
        }))}
      />
    </div>
  );
}
