export const instant = false;

import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { requireManagementAccess } from "@/lib/portal-access";
import { listManagedDocuments } from "@/features/documents/document-service";
import { hasEditorPermission } from "@/lib/permissions";
import {
  documentDownloadHref,
  documentFileKind,
  UNCATEGORIZED_CATEGORY_LABEL,
  UNCATEGORIZED_CATEGORY_VALUE,
} from "@/lib/content-query";
import { countManagedTrash } from "@/features/admin/trash-service";
import { canExportManagedContent } from "@/features/admin/content-csv";
import { ManageStatusTabs } from "@/features/admin/ManageStatusTabs";
import { ManageBulkBoard } from "@/features/admin/ManageBulkBoard";
import { DocumentBatchUpload } from "@/features/documents/DocumentBatchUpload";
import { DocumentManageBoard } from "@/features/documents/DocumentManageBoard";
import { getMaxUploadMb } from "@/lib/uploads";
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

const FILE_TYPES = ["PDF", "DOCX", "XLSX", "TXT"] as const;

export default async function ManageDocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    stav?: string | string[];
    kos?: string | string[];
    q?: string | string[];
    kategorie?: string | string[];
    tag?: string | string[];
    typ?: string | string[];
    razeni?: string | string[];
  }>;
}) {
  const user = await requireManagementAccess("documents");
  const query = parseManageListQuery(await searchParams);
  const [active, trashItems, trashCount, categories, tags] = await Promise.all([
    listManagedDocuments(user),
    query.trash ? listManagedDocuments(user, { trash: true }) : Promise.resolve([]),
    countManagedTrash({ user, entityType: "DOCUMENT" }),
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, slug: true, name: true, isActive: true },
    }),
    prisma.tag.findMany({
      where: { documents: { some: {} } },
      orderBy: { name: "asc" },
      select: { slug: true, name: true },
    }),
  ]);
  const source = query.trash ? trashItems : active;
  const filtered = sortManagedItems(
    filterManagedByTab(source, query.trash ? "vse" : query.tab).filter((document) => {
      if (query.categorySlug === UNCATEGORIZED_CATEGORY_VALUE) {
        if (document.category !== null) {
          return false;
        }
      } else if (query.categorySlug && document.category?.slug !== query.categorySlug) {
        return false;
      }
      if (query.tagSlugs.length > 0 && !query.tagSlugs.every((slug) => document.tags.some((row) => row.tag.slug === slug))) {
        return false;
      }
      if (query.fileType && documentFileKind(document.mimeType, document.fileName) !== query.fileType) {
        return false;
      }
      return matchesQuery(`${document.title} ${document.fileName} ${document.description ?? ""}`, query.query);
    }),
    query.sort,
  );
  const canCreate = user.role === "ADMIN" || hasEditorPermission(user, "documents", "canCreate");
  const canEdit = user.role === "ADMIN" || hasEditorPermission(user, "documents", "canEdit");
  const canDelete = user.role === "ADMIN" || hasEditorPermission(user, "documents", "canDelete");
  const canPublish = user.role === "ADMIN" || hasEditorPermission(user, "documents", "canPublish");
  const canExport = canExportManagedContent(user, "documents");
  const exportHref = query.trash ? "/api/v1/documents/export?kos=1" : "/api/v1/documents/export";

  return (
    <div>
      <PageHeader
        title="Správa dokumentů"
        description="Nahrávání příloh, stavy dokumentů a koš."
        actions={
          canCreate || canExport ? (
            <>
              {canExport ? (
                <a href={exportHref} className={buttonVariants({ variant: "outline" })}>
                  Exportovat CSV
                </a>
              ) : null}
              {canCreate ? (
                <Link href="/sprava/dokumenty/nahrat" className={buttonVariants({ variant: "default" })}>
                  + Nahrát dokument
                </Link>
              ) : null}
            </>
          ) : undefined
        }
      />
      <ManageStatusTabs baseHref="/sprava/dokumenty" active={query.tab} counts={countManageTabs(active, trashCount)} />
      <Suspense fallback={null}>
        <ContentFilterBar
          searchPlaceholder="Hledat v dokumentech"
          categories={categories.map((category) => ({ value: category.slug, label: category.name }))}
          tags={tags.map((tag) => ({ value: tag.slug, label: tag.name }))}
          extraSelects={[
            { name: "typ", label: "Typ souboru", options: FILE_TYPES.map((item) => ({ value: item, label: item })) },
            { name: "razeni", label: "Řazení", options: MANAGE_SORT_OPTIONS },
          ]}
        />
      </Suspense>
      {canCreate && !query.trash ? <DocumentBatchUpload canPublish={canPublish} maxUploadMb={getMaxUploadMb()} /> : null}
      {query.trash ? (
        <ManageBulkBoard
          module="documents"
          entityType="DOCUMENT"
          trash={query.trash}
          canEdit={canEdit}
          canDelete={canDelete}
          isAdmin={user.role === "ADMIN"}
          items={filtered.map((document) => ({
            id: document.id,
            title: document.title,
            meta: document.fileName,
            status: document.status,
            deleted: true,
            createdAt: document.createdAt.toISOString(),
            publishedAt: document.publishedAt ? document.publishedAt.toISOString() : null,
            archivedAt: document.archivedAt ? document.archivedAt.toISOString() : null,
            deletedAt: document.deletedAt ? document.deletedAt.toISOString() : null,
            downloadHref: documentDownloadHref(document.id, { disposition: "attachment", adminPreview: true }),
          }))}
        />
      ) : (
        <DocumentManageBoard
          canEdit={canEdit}
          canDelete={canDelete}
          canPublish={canPublish}
          canExport={canExport}
          categories={categories
            .filter((category) => category.isActive)
            .map((category) => ({ id: category.id, name: category.name }))}
          items={filtered.map((document) => ({
            id: document.id,
            title: document.title,
            fileName: document.fileName,
            mimeType: document.mimeType,
            status: document.status,
            categoryName: document.category?.name ?? UNCATEGORIZED_CATEGORY_LABEL,
            createdAt: document.createdAt.toISOString(),
            publishedAt: document.publishedAt ? document.publishedAt.toISOString() : null,
            archivedAt: document.archivedAt ? document.archivedAt.toISOString() : null,
            deletedAt: document.deletedAt ? document.deletedAt.toISOString() : null,
          }))}
        />
      )}
    </div>
  );
}
