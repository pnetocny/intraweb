export const instant = false;

import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { listManagedForms } from "@/features/forms/form-service";
import { hasEditorPermission } from "@/lib/permissions";
import { countManagedTrash } from "@/features/admin/trash-service";
import { ManageStatusTabs } from "@/features/admin/ManageStatusTabs";
import { FormManageBoard } from "@/features/forms/FormManageBoard";
import { ContentFilterBar } from "@/features/taxonomy/ContentFilterBar";
import {
  countManageTabs,
  filterManagedByTab,
  MANAGE_SORT_OPTIONS,
  matchesQuery,
  parseManageListQuery,
  sortManagedItems,
} from "@/features/admin/manage-list";

export default async function ManageFormsPage({
  searchParams,
}: {
  searchParams: Promise<{
    stav?: string | string[];
    kos?: string | string[];
    q?: string | string[];
    razeni?: string | string[];
  }>;
}) {
  const user = await requireManagementAccess("forms");
  const query = parseManageListQuery(await searchParams);
  const [active, trashItems, trashCount] = await Promise.all([
    listManagedForms(user),
    query.trash ? listManagedForms(user, { trash: true }) : Promise.resolve([]),
    countManagedTrash({ user, entityType: "FORM" }),
  ]);
  const source = query.trash ? trashItems : active;
  const filtered = sortManagedItems(
    filterManagedByTab(source, query.trash ? "vse" : query.tab).filter((form) => matchesQuery(form.title, query.query)),
    query.sort,
  );
  const canCreate = user.role === "ADMIN" || hasEditorPermission(user, "forms", "canCreate");
  const canEdit = user.role === "ADMIN" || hasEditorPermission(user, "forms", "canEdit");
  const canDelete = user.role === "ADMIN" || hasEditorPermission(user, "forms", "canDelete");
  const canPublish = user.role === "ADMIN" || hasEditorPermission(user, "forms", "canPublish");

  return (
    <div>
      <PageHeader title="Správa formulářů" description="Tvorba formulářů, stav publikace a přehled obdržených odpovědí." />
      <ManageStatusTabs baseHref="/sprava/formulare" active={query.tab} counts={countManageTabs(active, trashCount)} />
      <Suspense fallback={null}>
        <ContentFilterBar
          searchPlaceholder="Hledat ve formulářích"
          tags={[]}
          extraSelects={[{ name: "razeni", label: "Řazení", options: MANAGE_SORT_OPTIONS }]}
        />
      </Suspense>
      <div className="mb-4 flex flex-wrap gap-3">
        {canCreate && !query.trash ? (
          <Link
            href="/sprava/formulare/nova"
            className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
          >
            Nový formulář
          </Link>
        ) : null}
      </div>
      <FormManageBoard
        trash={query.trash}
        canEdit={canEdit}
        canDelete={canDelete}
        canPublish={canPublish}
        isAdmin={user.role === "ADMIN"}
        emptyTitle={query.trash ? "Koš formulářů je prázdný" : "Žádné formuláře"}
        emptyDescription={query.trash ? "V koši teď nejsou žádné formuláře." : "Zatím tu nejsou žádné formuláře ke správě."}
        items={filtered.map((form) => ({
          id: form.id,
          title: form.title,
          status: form.status,
          submissionCount: form._count.submissions,
          createdAt: form.createdAt.toISOString(),
          publishedAt: form.publishedAt ? form.publishedAt.toISOString() : null,
          archivedAt: form.archivedAt ? form.archivedAt.toISOString() : null,
          deletedAt: form.deletedAt ? form.deletedAt.toISOString() : null,
        }))}
      />
    </div>
  );
}
