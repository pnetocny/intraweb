import Link from "next/link";
import { Newspaper } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatPragueDate } from "@/lib/prague-time";

export type LatestNewsItem = {
  id: string;
  slug: string;
  title: string;
  perex: string;
  publishedAt: Date | null;
  updatedAt: Date;
  categoryName: string;
  tagNames: string[];
  coverSrc: string | null;
};

export function LatestNewsWidget({
  articles,
  wide = true,
}: {
  articles: LatestNewsItem[];
  wide?: boolean;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">Poslední aktuality</h2>
        <Link href="/aktuality" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
          Všechny aktuality
        </Link>
      </div>
      {articles.length === 0 ? (
        <p className="mt-3 text-[length:14px] leading-5 text-[var(--text-muted)]">Ve vaší audience teď nejsou žádné publikované články.</p>
      ) : (
        <ul className={wide ? "mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" : "mt-3 grid gap-3"}>
          {articles.map((article) => {
            const date = article.publishedAt ?? article.updatedAt;
            return (
              <li key={article.id}>
                <Link
                  href={`/aktuality/${article.slug}`}
                  className="flex h-full flex-col overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
                >
                  {article.coverSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={article.coverSrc} alt="" className="h-32 w-full object-cover bg-[var(--surface-muted)]" />
                  ) : (
                    <div className="flex h-32 items-center justify-center bg-[var(--surface-muted)]">
                      <Newspaper className="size-6 text-[var(--text-muted)]" aria-hidden />
                    </div>
                  )}
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{article.categoryName}</Badge>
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
