export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { getReaderArticleBySlug, loadVideoDurationMap } from "@/features/news/article-service";
import { resolveArticleCoverSrc } from "@/features/dashboard/article-cover";
import { ArticleCoverImage } from "@/features/news/ArticleCoverImage";
import { ArticleVideoPlayer } from "@/features/news/ArticleVideoPlayer";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import { Badge } from "@/components/ui/badge";
import { TagChip } from "@/features/taxonomy/TagFilterBar";
import { tagFilterSearchParams } from "@/lib/tag-query";
import { formatPragueDate } from "@/lib/prague-time";
import { prisma } from "@/lib/db";
import { shouldRequireMandatoryRead } from "@/lib/read-receipts";
import { MandatoryConfirmBar } from "@/features/news/MandatoryConfirmBar";
import { isArticleMarkedRead } from "@/features/news/article-read-service";
import { ArticleReadToggle } from "@/features/news/ArticleReadToggle";
import { listReaderPolls } from "@/features/polls/poll-service";
import { PollVoteCard } from "@/features/polls/PollVoteCard";
import { resolveDocumentListsForBody } from "@/features/documents/document-service";

export default async function ArticleDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requirePortalUser();
  await requireEnabledModule("news");
  const { slug } = await params;
  const article = await getReaderArticleBySlug(user, slug);
  if (!article) {
    notFound();
  }
  const [receipts, alreadyRead, videoDurations, attachedPolls, documentLists] = await Promise.all([
    prisma.readReceipt.findMany({
      where: { userId: user.id, articleId: article.id },
      select: { articleVersion: true },
    }),
    article.isMandatory
      ? Promise.resolve(false)
      : isArticleMarkedRead(user.id, article.id, article.version),
    loadVideoDurationMap([article.coverVideoMediaId]),
    listReaderPolls(user, { articleId: article.id }),
    resolveDocumentListsForBody(user, article.body),
  ]);
  const attachedPoll = attachedPolls[0] ?? null;
  const needsMandatoryConfirm = shouldRequireMandatoryRead({
    isMandatory: article.isMandatory,
    status: article.status,
    articleVersion: article.version,
    receipts,
  });
  const coverSrc = resolveArticleCoverSrc(article);
  const videoSrc = article.coverVideoMediaId ? `/api/v1/media/${article.coverVideoMediaId}` : null;
  const videoDuration = article.coverVideoMediaId ? (videoDurations.get(article.coverVideoMediaId) ?? null) : null;
  const published = article.publishedAt ?? article.updatedAt;

  return (
    <article className="min-w-0 max-w-[var(--article-max)]">
      <p className="mb-4">
        <Link
          href="/aktuality"
          className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Zpět na aktuality
        </Link>
      </p>
      <PageHeader title={article.title} />
      {needsMandatoryConfirm ? <MandatoryConfirmBar articleId={article.id} /> : null}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {article.category ? <Badge variant="outline">{article.category.name}</Badge> : null}
        {article.isMandatory ? (
          <span className="rounded-full bg-[var(--status-warning-bg)] px-2 py-0.5 text-[length:12px] font-medium leading-4 text-[var(--status-warning)]">
            Povinné
          </span>
        ) : null}
        <span className="text-[length:12px] leading-4 text-[var(--text-muted)]">{formatPragueDate(published)}</span>
        {article.tags.map((row) => (
          <TagChip
            key={row.tag.id}
            href={`/aktuality${tagFilterSearchParams([row.tag.slug])}`}
            name={row.tag.name}
          />
        ))}
        {!article.isMandatory ? (
          <div className="ml-auto">
            <ArticleReadToggle articleId={article.id} initialRead={alreadyRead} />
          </div>
        ) : null}
      </div>
      {videoSrc ? (
        <ArticleVideoPlayer
          src={videoSrc}
          posterSrc={coverSrc}
          durationSeconds={videoDuration}
          className="mb-4"
        />
      ) : coverSrc ? (
        <ArticleCoverImage
          src={coverSrc}
          className="mb-4 aspect-video w-full rounded-[var(--radius)]"
          hideWhenEmpty
        />
      ) : null}
      {article.perex ? <p className="intraweb-perex">{article.perex}</p> : null}
      <BlockNoteRenderer body={article.body} documentLists={documentLists} />
      {attachedPoll ? (
        <section className="mt-8" aria-label="Připojená anketa">
          <PollVoteCard poll={attachedPoll} layout="embedded" />
        </section>
      ) : null}
    </article>
  );
}
