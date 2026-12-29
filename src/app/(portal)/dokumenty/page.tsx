export const instant = false;

import { Suspense } from "react";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listReaderDocuments } from "@/features/documents/document-service";
import { parseTagSlugs, tagFilterSearchParams } from "@/lib/tag-query";
import { TagChip, TagFilterBar } from "@/features/taxonomy/TagFilterBar";
import { prisma } from "@/lib/db";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string | string[] }>;
}) {
  const user = await requirePortalUser();
  await requireEnabledModule("documents");
  const params = await searchParams;
  const tagSlugs = parseTagSlugs(params.tag);
  const [documents, tags] = await Promise.all([
    listReaderDocuments(user, { tagSlugs }),
    prisma.tag.findMany({
      where: { documents: { some: { document: { deletedAt: null, status: "PUBLISHED" } } } },
      orderBy: { name: "asc" },
      select: { slug: true, name: true },
    }),
  ]);

  return (
    <div>
      <PageHeader title="Dokumenty" description="Knihovna dokumentů ve vaší audience. Stažení probíhá přes autorizované API." />
      <Suspense fallback={null}>
        <TagFilterBar tags={tags} selected={tagSlugs} />
      </Suspense>
      {documents.length === 0 ? (
        <EmptyState
          title="Knihovna je prázdná"
          description={
            tagSlugs.length > 0
              ? "Pro vybrané štítky tu nejsou žádné dokumenty, které byste mohli zobrazit."
              : "Zatím tu nejsou žádné dokumenty, které byste mohli zobrazit."
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {documents.map((document) => (
            <li
              key={document.id}
              id={document.id}
              className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3"
            >
              <p className="font-semibold text-[var(--text-primary)]">{document.title}</p>
              <p className="text-[length:14px] text-[var(--text-muted)]">{document.description ?? document.fileName}</p>
              {document.tags.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {document.tags.map((row) => (
                    <TagChip
                      key={row.tag.id}
                      href={`/dokumenty${tagFilterSearchParams([row.tag.slug])}`}
                      name={row.tag.name}
                    />
                  ))}
                </div>
              ) : null}
              <a
                href={`/api/v1/documents/${document.id}/download`}
                className="mt-2 inline-block text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
              >
                Stáhnout
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
