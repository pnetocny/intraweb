export const instant = false;

import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { getReaderArticleBySlug } from "@/features/news/article-service";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import { Badge } from "@/components/ui/badge";
import { TagChip } from "@/features/taxonomy/TagFilterBar";
import { tagFilterSearchParams } from "@/lib/tag-query";

export default async function ArticleDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requirePortalUser();
  await requireEnabledModule("news");
  const { slug } = await params;
  const article = await getReaderArticleBySlug(user, slug);
  if (!article) {
    notFound();
  }

  return (
    <article className="max-w-[var(--article-max)]">
      <PageHeader title={article.title} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Badge variant="outline">{article.category.name}</Badge>
        {article.isMandatory ? <Badge>Povinné čtení</Badge> : null}
        {article.tags.map((row) => (
          <TagChip
            key={row.tag.id}
            href={`/aktuality${tagFilterSearchParams([row.tag.slug])}`}
            name={row.tag.name}
          />
        ))}
      </div>
      {article.perex ? <p className="intraweb-perex">{article.perex}</p> : null}
      <BlockNoteRenderer body={article.body} />
    </article>
  );
}
