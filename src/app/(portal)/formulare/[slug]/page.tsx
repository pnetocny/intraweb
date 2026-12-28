export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { getReaderFormBySlug } from "@/features/forms/form-service";
import { parseFormBody, emptyFormBody } from "@/lib/blocknote-content";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import { FormFill } from "@/features/forms/FormFill";

export default async function FormDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requirePortalUser();
  await requireEnabledModule("documents");
  const { slug } = await params;
  const form = await getReaderFormBySlug(user, slug);
  if (!form) {
    notFound();
  }
  const body = parseFormBody(form.body) ?? emptyFormBody();

  return (
    <div className="max-w-[var(--article-max)]">
      <PageHeader title={form.title} description="Vyplňte pole a odešlete formulář za sebe." />
      <BlockNoteRenderer body={body.blocks} />
      <div className="mt-6">
        <FormFill slug={form.slug} fields={body.fields} />
      </div>
    </div>
  );
}
