export const instant = false;

import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { listManagedDocuments } from "@/features/documents/document-service";
import { listManagedForms } from "@/features/forms/form-service";
import { hasEditorPermission } from "@/lib/permissions";

export default async function ManageDocumentsPage() {
  const user = await requireManagementAccess("documents");
  const [documents, forms] = await Promise.all([listManagedDocuments(user), listManagedForms(user)]);
  const canCreate = user.role === "ADMIN" || hasEditorPermission(user, "documents", "canCreate");

  return (
    <div>
      <PageHeader title="Správa dokumentů" description="Nahrávání příloh a správa formulářů." />
      {canCreate ? (
        <div className="mb-4 flex flex-wrap gap-3">
          <Link href="/sprava/dokumenty/nahrat" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
            Nahrát dokument
          </Link>
          <Link href="/sprava/dokumenty/formular" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
            Nový formulář
          </Link>
        </div>
      ) : null}
      {documents.length === 0 ? (
        <EmptyState title="Žádné dokumenty ke správě" description="Zatím tu nejsou žádné dokumenty v editorském přehledu." />
      ) : (
        <ul className="mb-8 flex flex-col gap-2">
          {documents.map((document) => (
            <li key={document.id} className="rounded-[var(--radius)] border border-[var(--border)] px-4 py-3">
              <p className="font-semibold">{document.title}</p>
              <p className="text-[length:12px] text-[var(--text-muted)]">
                {document.status} · {document.fileName}
              </p>
              <a
                href={`/api/v1/documents/${document.id}/download?view=adminPreview`}
                className="text-[length:14px] text-[var(--brand-primary)] underline-offset-4 hover:underline"
              >
                Stáhnout náhled
              </a>
            </li>
          ))}
        </ul>
      )}
      <h2 className="mb-3 text-[length:18px] font-semibold">Formuláře</h2>
      {forms.length === 0 ? (
        <EmptyState title="Žádné formuláře" description="Zatím tu nejsou žádné formuláře ke správě." />
      ) : (
        <ul className="flex flex-col gap-2">
          {forms.map((form) => (
            <li key={form.id} className="rounded-[var(--radius)] border border-[var(--border)] px-4 py-3">
              {form.title} · {form.status}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
