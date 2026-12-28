export const instant = false;

import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listReaderDocuments } from "@/features/documents/document-service";

export default async function DocumentsPage() {
  const user = await requirePortalUser();
  await requireEnabledModule("documents");
  const documents = await listReaderDocuments(user);

  return (
    <div>
      <PageHeader title="Dokumenty" description="Knihovna dokumentů ve vaší audience. Stažení probíhá přes autorizované API." />
      {documents.length === 0 ? (
        <EmptyState title="Knihovna je prázdná" description="Zatím tu nejsou žádné dokumenty, které byste mohli zobrazit." />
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
