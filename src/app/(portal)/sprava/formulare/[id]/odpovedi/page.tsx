export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { FormResultsBoard } from "@/features/forms/FormResultsBoard";
import { listAssignableUsers, loadFormResults } from "@/features/forms/form-results";
import { canManageFormResponses } from "@/features/forms/form-service";

export default async function FormResponsesPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePortalUser();
  await requireEnabledModule("documents");
  const { id } = await params;
  const result = await loadFormResults(user, id);
  if (!result.ok) {
    notFound();
  }
  const assignableUsers = await listAssignableUsers();
  return (
    <div>
      <PageHeader
        title={`Odpovědi: ${result.form.title}`}
        description="Souhrn výsledků, jednotlivé odpovědi a workflow zpracování."
      />
      <FormResultsBoard
        formId={result.form.id}
        fields={result.fields}
        summary={result.summary}
        submissions={result.submissions}
        assignableUsers={assignableUsers}
        canManageWorkflow={canManageFormResponses(user)}
      />
    </div>
  );
}
