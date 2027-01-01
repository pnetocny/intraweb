export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { getReaderFormBySlug, userAlreadySubmitted } from "@/features/forms/form-service";
import { parseFormBody, emptyFormBody } from "@/lib/blocknote-content";
import { parseWorkflowConfig } from "@/features/forms/form-schema";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import { FormFill } from "@/features/forms/FormFill";
import { resolveDocumentListsForBody } from "@/features/documents/document-service";

export default async function FormDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requirePortalUser();
  await requireEnabledModule("documents");
  const { slug } = await params;
  const form = await getReaderFormBySlug(user, slug);
  if (!form) {
    notFound();
  }
  const body = parseFormBody(form.body) ?? emptyFormBody();
  const workflow = parseWorkflowConfig(form.workflowConfig);
  const [alreadySubmitted, documentLists] = await Promise.all([
    !workflow.allowMultipleSubmissions ? userAlreadySubmitted(form.id, user.id) : Promise.resolve(false),
    resolveDocumentListsForBody(user, body.blocks),
  ]);

  return (
    <div className="max-w-[var(--article-max)]">
      <PageHeader
        title={form.title}
        description={workflow.isAnonymous ? "Vyplňte pole. Odpovědi se zpracují anonymně." : "Vyplňte pole a odešlete formulář za sebe."}
      />
      <BlockNoteRenderer body={body.blocks} documentLists={documentLists} />
      <div className="mt-6">
        <FormFill
          slug={form.slug}
          fields={body.fields}
          confirmationMessage={workflow.confirmationMessage}
          alreadySubmitted={alreadySubmitted}
          anonymous={workflow.isAnonymous}
        />
      </div>
    </div>
  );
}
