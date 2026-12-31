export const instant = false;

import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { requireManagementAccess } from "@/lib/portal-access";
import { listManagedPages } from "@/features/pages/page-service";
import { hasEditorPermission } from "@/lib/permissions";
import { countManagedTrash } from "@/features/admin/trash-service";
import { ManageStatusTabs } from "@/features/admin/ManageStatusTabs";
import { ManageBulkBoard } from "@/features/admin/ManageBulkBoard";
import { ContentFilterBar } from "@/features/taxonomy/ContentFilterBar";
import {
  countManageTabs,
  filterManagedByTab,
  matchesQuery,
  parseManageListQuery,
  PAGE_MANAGE_SORT_OPTIONS,
} from "@/features/admin/manage-list";
import { arrangeManagedPages, filterManagedPagesWithAncestors } from "@/features/pages/page-manage-tree";
import { firstSearchParam } from "@/lib/content-query";

export default async function ManagePagesPage({
  searchParams,
}: {
  searchParams: Promise<{
    stav?: string | string[];
    kos?: string | string[];
    q?: string | string[];
    razeni?: string | string[];
  }>;
}) {
  const user = await requireManagementAccess("pages");
  const rawParams = await searchParams;
  const query = parseManageListQuery(rawParams);
  const sort = firstSearchParam(rawParams.razeni) ? query.sort : "poradi";
  const [active, trashItems, trashCount] = await Promise.all([
    listManagedPages(user),
    query.trash ? listManagedPages(user, { trash: true }) : Promise.resolve([]),
    countManagedTrash({ user, entityType: "PAGE" }),
  ]);
  const source = query.trash ? trashItems : active;
  const tabFiltered = filterManagedByTab(source, query.trash ? "vse" : query.tab);
  const queryFiltered = query.trash
    ? tabFiltered.filter((page) => matchesQuery(page.title, query.query))
    : filterManagedPagesWithAncestors(tabFiltered, query.query);
  const filtered = arrangeManagedPages(queryFiltered, sort, query.trash);
  const canCreate = user.role === "ADMIN" || hasEditorPermission(user, "pages", "canCreate");
  const canEdit = user.role === "ADMIN" || hasEditorPermission(user, "pages", "canEdit");
  const canDelete = user.role === "ADMIN" || hasEditorPermission(user, "pages", "canDelete");
  const canPublish = user.role === "ADMIN" || hasEditorPermission(user, "pages", "canPublish");
  const reparentOptions = active
    .filter((page) => page.isHub || page.childCount > 0)
    .map((page) => ({ id: page.id, title: page.title }));

  return (
    <div>
      <PageHeader
        title="Správa stránek"
        description="Statické stránky mimo aktuality, včetně rozcestníků, pořadí, cílení, publikace a koše."
        actions={
          canCreate ? (
            <Link href="/sprava/stranky/nova" className={buttonVariants({ variant: "default" })}>
              + Nová stránka
            </Link>
          ) : undefined
        }
      />
      <ManageStatusTabs baseHref="/sprava/stranky" active={query.tab} counts={countManageTabs(active, trashCount)} />
      <Suspense fallback={null}>
        <ContentFilterBar
          searchPlaceholder="Hledat ve stránkách"
          tags={[]}
          extraSelects={[{ name: "razeni", label: "Řazení", options: PAGE_MANAGE_SORT_OPTIONS }]}
        />
      </Suspense>
      <ManageBulkBoard
        module="pages"
        entityType="PAGE"
        trash={query.trash}
        searchQuery={query.query}
        canEdit={canEdit}
        canDelete={canDelete}
        canPublish={canPublish}
        isAdmin={user.role === "ADMIN"}
        reparentOptions={reparentOptions}
        items={filtered.map((page) => ({
          id: page.id,
          parentId: page.effectiveParentId,
          title: page.title,
          meta: query.trash ? page.slug : `Pořadí ${page.sortOrder} · /stranky/${page.slug}`,
          href: `/sprava/stranky/${page.id}`,
          status: page.status,
          deleted: query.trash,
          createdAt: page.createdAt.toISOString(),
          publishedAt: page.publishedAt ? page.publishedAt.toISOString() : null,
          archivedAt: page.archivedAt ? page.archivedAt.toISOString() : null,
          deletedAt: page.deletedAt ? page.deletedAt.toISOString() : null,
          depth: page.depth,
          childCount: page.childCount,
          visibleChildCount: page.visibleChildCount,
          sortOrder: page.sortOrder,
          canMoveUp: page.canMoveUp,
          canMoveDown: page.canMoveDown,
          isHub: page.isHub,
        }))}
      />
    </div>
  );
}
