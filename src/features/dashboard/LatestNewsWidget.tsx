import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ArticleCoverMedia } from "@/features/news/ArticleCoverMedia";
import { PollVoteCard } from "@/features/polls/PollVoteCard";
import type { ReaderPoll } from "@/features/polls/poll-types";
import { formatPragueDate } from "@/lib/prague-time";

export type LatestNewsItem = {
  id: string;
  slug: string;
  title: string;
  perex: string;
  publishedAt: Date | null;
  updatedAt: Date;
  categoryName: string | null;
  tagNames: string[];
  coverSrc: string | null;
  videoSrc?: string | null;
  videoDurationSeconds?: number | null;
};

export type LatestNewsFeedEntry =
  | { kind: "article"; article: LatestNewsItem }
  | { kind: "poll"; poll: ReaderPoll };

export function LatestNewsWidget({
  items,
  wide = true,
  allHiddenAsRead = false,
}: {
  items: LatestNewsFeedEntry[];
  wide?: boolean;
  allHiddenAsRead?: boolean;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">Poslední aktuality</h2>
        <Link href="/aktuality" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
          Všechny aktuality
        </Link>
      </div>
      {items.length === 0 ? (
        allHiddenAsRead ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3">
            <p className="text-[length:14px] leading-5 text-[var(--text-primary)]">
              Všechny poslední aktuality máte přečtené.
            </p>
            <Link
              href="/aktuality"
              className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
            >
              Otevřít všechny aktuality
            </Link>
          </div>
        ) : (
          <p className="mt-3 text-[length:14px] leading-5 text-[var(--text-muted)]">
            Ve vaší audience teď nejsou žádné publikované články ani ankety.
          </p>
        )
      ) : (
        <ul className={wide ? "mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" : "mt-3 grid gap-3"}>
          {items.map((entry) => {
            if (entry.kind === "poll") {
              return (
                <li key={`poll-${entry.poll.id}`} className="h-full">
                  <PollVoteCard poll={entry.poll} layout="home" />
                </li>
              );
            }
            const { article } = entry;
            const date = article.publishedAt ?? article.updatedAt;
            return (
              <li key={`article-${article.id}`} className="h-full">
                <Link
                  href={`/aktuality/${article.slug}`}
                  className="flex h-full flex-col overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
                >
                  <ArticleCoverMedia
                    coverSrc={article.coverSrc}
                    videoSrc={article.videoSrc}
                    videoDurationSeconds={article.videoDurationSeconds}
                    className="h-32 w-full"
                    iconSize="sm"
                  />
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {article.categoryName ? <Badge variant="outline">{article.categoryName}</Badge> : null}
                      {article.tagNames.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[length:12px] leading-4 text-[var(--text-primary)]"
                        >
                          {tag}
                        </span>
                      ))}
                      <span className="ml-auto text-[length:12px] leading-4 text-[var(--text-muted)]">{formatPragueDate(date)}</span>
                    </div>
                    <p className="text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">{article.title}</p>
                    {article.perex ? (
                      <p className="line-clamp-2 text-[length:14px] leading-5 text-[var(--text-muted)]">{article.perex}</p>
                    ) : null}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
