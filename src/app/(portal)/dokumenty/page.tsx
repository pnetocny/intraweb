export const instant = false;

import Link from "next/link";
import { Suspense } from "react";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionHeroBanner } from "@/components/shared/SectionHeroBanner";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listReaderDocuments } from "@/features/documents/document-service";
import { DocumentLibrary, DocumentsManageLink } from "@/features/documents/DocumentLibrary";
import {
  DOCUMENT_LIBRARY_FILE_TYPES,
  DOCUMENT_LIBRARY_SORT_DEFAULT_LABEL,
  DOCUMENT_LIBRARY_SORT_OPTIONS,
  filterAndSortReaderDocuments,
  parseDocumentLibrarySort,
} from "@/features/documents/document-library-query";
import { ContentFilterBar } from "@/features/taxonomy/ContentFilterBar";
import { firstSearchParam, UNCATEGORIZED_CATEGORY_LABEL } from "@/lib/content-query";
import { canAccessManagement } from "@/lib/navigation";
import { listEnabledModules } from "@/lib/modules";
import { parseTagSlugs } from "@/lib/tag-query";
import { prisma } from "@/lib/db";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    tag?: string | string[];
    kategorie?: string | string[];
    typ?: string | string[];
    razeni?: string | string[];
  }>;
}) {
  const user = await requirePortalUser();
  await requireEnabledModule("documents");
  const params = await searchParams;
  const query = firstSearchParam(params.q);
  const tagSlugs = parseTagSlugs(params.tag);
  const categorySlug = firstSearchParam(params.kategorie);
  const fileType = firstSearchParam(params.typ).toUpperCase();
  const sortParam = firstSearchParam(params.razeni);
  const sort = parseDocumentLibrarySort(sortParam);
  const [documents, tags, categories, enabledModules] = await Promise.all([
    listReaderDocuments(user, { tagSlugs }),
    prisma.tag.findMany({
      where: { documents: { some: { document: { deletedAt: null, status: "PUBLISHED" } } } },
      orderBy: { name: "asc" },
      select: { slug: true, name: true },
    }),
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { slug: true, name: true },
    }),
    listEnabledModules(),
  ]);

  const filtered = filterAndSortReaderDocuments(documents, {
    query,
    categorySlug,
    fileType,
    sort,
  });
  const hasFilters = Boolean(query || categorySlug || fileType || tagSlugs.length > 0);
  const canManage = canAccessManagement(user, "documents", enabledModules);

  return (
    <div className="min-w-0">
      <SectionHeroBanner sectionKey="documents" />
      <PageHeader
        title="Dokumenty"
        description="Knihovna směrnic, šablon a provozních podkladů. Stažení probíhá přes autorizované API."
        actions={
          <div className="flex flex-wrap gap-3">
            <Link
              href="/formulare"
              className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
            >
              Formuláře
            </Link>
            {canManage ? <DocumentsManageLink /> : null}
          </div>
        }
      />
      <Suspense fallback={null}>
        <ContentFilterBar
          searchPlaceholder="Hledat v dokumentech"
          categories={categories.map((category) => ({ value: category.slug, label: category.name }))}
          tags={tags.map((tag) => ({ value: tag.slug, label: tag.name }))}
          extraSelects={[
            {
              name: "typ",
              label: "Typ souboru",
              options: DOCUMENT_LIBRARY_FILE_TYPES.map((type) => ({ value: type, label: type })),
            },
            {
              name: "razeni",
              label: "Řazení",
              emptyLabel: DOCUMENT_LIBRARY_SORT_DEFAULT_LABEL,
              options: DOCUMENT_LIBRARY_SORT_OPTIONS,
            },
          ]}
        />
      </Suspense>
      {filtered.length === 0 ? (
        <EmptyState
          title="Knihovna je prázdná"
          description={
            hasFilters
              ? "Pro zadané filtry tu nejsou žádné dokumenty, které byste mohli zobrazit."
              : "Zatím tu nejsou žádné dokumenty, které byste mohli zobrazit."
          }
        />
      ) : (
        <DocumentLibrary
          documents={filtered.map((document) => ({
            id: document.id,
            title: document.title,
            description: document.description,
            fileName: document.fileName,
            mimeType: document.mimeType,
            byteSize: document.byteSize,
            updatedAt: document.updatedAt,
            categoryName: document.category?.name ?? UNCATEGORIZED_CATEGORY_LABEL,
            tags: document.tags.map((row) => row.tag),
          }))}
        />
      )}
    </div>
  );
}
