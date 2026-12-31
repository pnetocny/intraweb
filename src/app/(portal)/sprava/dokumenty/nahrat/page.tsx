export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { DocumentUploadForm } from "@/features/documents/DocumentUploadForm";
import { hasEditorPermission } from "@/lib/permissions";
import { getMaxUploadMb } from "@/lib/uploads";

export default async function UploadDocumentPage() {
  const user = await requireManagementAccess("documents");
  if (user.role !== "ADMIN" && !hasEditorPermission(user, "documents", "canCreate")) {
    notFound();
  }
  const maxUploadMb = getMaxUploadMb();
  return (
    <div>
      <PageHeader
        title="Nahrát dokument"
        description={`Povolené typy: PDF, DOCX, XLSX a TXT (max. ${maxUploadMb} MB). Soubor se uloží mimo veřejnou složku.`}
      />
      <DocumentUploadForm
        canPublish={user.role === "ADMIN" || hasEditorPermission(user, "documents", "canPublish")}
        maxUploadMb={maxUploadMb}
      />
    </div>
  );
}
