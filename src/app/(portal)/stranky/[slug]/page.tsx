export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePortalUser } from "@/lib/portal-access";
import { getReaderPageBySlug } from "@/features/pages/page-service";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";

export default async function StaticPageDetail({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requirePortalUser();
  const { slug } = await params;
  const page = await getReaderPageBySlug(user, slug);
  if (!page) {
    notFound();
  }

  return (
    <article className="max-w-[var(--article-max)]">
      <PageHeader title={page.title} />
      <BlockNoteRenderer body={page.body} />
    </article>
  );
}
