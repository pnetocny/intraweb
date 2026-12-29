export const instant = false;

import Link from "next/link";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { listManagedDocuments } from "@/features/documents/document-service";
import { listManagedForms } from "@/features/forms/form-service";
import { hasEditorPermission } from "@/lib/permissions";
import { documentDownloadHref, firstSearchParam } from "@/lib/content-query";
import { countManagedTrash } from "@/features/admin/trash-service";
import { canExportManagedContent } from "@/features/admin/content-csv";
import { ManageTrashTabs } from "@/features/admin/ManageTrashTabs";
import { ManageBulkBoard } from "@/features/admin/ManageBulkBoard";
import { ManageSimpleTrashList } from "@/features/admin/ManageSimpleTrashList";
import { DocumentBatchUpload } from "@/features/documents/DocumentBatchUpload";
import { DocumentManageBoard } from "@/features/documents/DocumentManageBoard";

export default async function ManageDocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ kos?: string | string[] }>;
}) {
  const user = await requireManagementAccess("documents");
  const params = await searchParams;
  const trash = firstSearchParam(params.kos) === "1";
  const [documents, forms, documentTrashCount, formTrashCount] = await Promise.all([
    listManagedDocuments(user, { trash }),
    listManagedForms(user, { trash }),
    countManagedTrash({ user, entityType: "DOCUMENT" }),
    countManagedTrash({ user, entityType: "FORM" }),
  ]);
  const canCreate = user.role === "ADMIN" || hasEditorPermission(user, "documents", "canCreate");
  const canEdit = user.role === "ADMIN" || hasEditorPermission(user, "documents", "canEdit");
  const canDelete = user.role === "ADMIN" || hasEditorPermission(user, "documents", "canDelete");
  const canPublish = user.role === "ADMIN" || hasEditorPermission(user, "documents", "canPublish");
  const canExport = canExportManagedContent(user, "documents");
  const exportHref = trash ? "/api/v1/documents/export?kos=1" : "/api/v1/documents/export";

  return (
    <div>
      <PageHeader title="Správa dokumentů" description="Nahrávání příloh a správa formulářů." />
      <ManageTrashTabs
        activeHref="/sprava/dokumenty"
        trashHref="/sprava/dokumenty?kos=1"
        trash={trash}
        trashCount={documentTrashCount + formTrashCount}
      />
      <div className="mb-4 flex flex-wrap gap-3">
        {canCreate && !trash ? (
          <>
            <Link href="/sprava/dokumenty/nahrat" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
              Nahrát dokument
            </Link>
            <Link href="/sprava/dokumenty/formular" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
              Nový formulář
            </Link>
          </>
        ) : null}
        {canExport ? (
          <a href={exportHref} className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
            Exportovat CSV
          </a>
        ) : null}
      </div>
      {canCreate && !trash ? <DocumentBatchUpload canPublish={canPublish} /> : null}
      {trash ? (
        <ManageBulkBoard
          module="documents"
          entityType="DOCUMENT"
          trash={trash}
          canEdit={canEdit}
          canDelete={canDelete}
          isAdmin={user.role === "ADMIN"}
          items={documents.map((document) => ({
            id: document.id,
            title: document.title,
            meta: `${document.status} · ${document.fileName}`,
            downloadHref: documentDownloadHref(document.id, { disposition: "attachment", adminPreview: true }),
          }))}
        />
      ) : (
        <DocumentManageBoard
          canEdit={canEdit}
          canDelete={canDelete}
          canPublish={canPublish}
          items={documents.map((document) => ({
            id: document.id,
            title: document.title,
            fileName: document.fileName,
            mimeType: document.mimeType,
            status: document.status,
            categoryName: document.category.name,
          }))}
        />
      )}
      <h2 className="mb-3 mt-8 text-[length:18px] font-semibold">Formuláře</h2>
      <ManageSimpleTrashList
        entityType="FORM"
        trash={trash}
        canDelete={canDelete}
        isAdmin={user.role === "ADMIN"}
        emptyTitle={trash ? "Koš formulářů je prázdný" : "Žádné formuláře"}
        emptyDescription={trash ? "V koši teď nejsou žádné formuláře." : "Zatím tu nejsou žádné formuláře ke správě."}
        items={forms.map((form) => ({
          id: form.id,
          title: form.title,
          status: form.status,
        }))}
      />
    </div>
  );
}
