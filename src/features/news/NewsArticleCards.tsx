import Link from "next/link";
import {
  BookOpen,
  CalendarDays,
  Monitor,
  Newspaper,
  Shield,
  Users,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TagChip } from "@/features/taxonomy/TagFilterBar";
import { tagFilterSearchParams } from "@/lib/tag-query";
import { formatPragueDate } from "@/lib/prague-time";

export type NewsCardArticle = {
  id: string;
  slug: string;
  title: string;
  perex: string;
  isMandatory: boolean;
  mandatoryState?: "unread" | "read" | null;
  publishedAt: Date | null;
  updatedAt: Date;
  categorySlug: string;
  categoryName: string;
  tags: Array<{ id: string; slug: string; name: string }>;
  coverSrc: string | null;
};

function CategoryIcon({ slug }: { slug: string }) {
  const className = "size-8 text-[var(--text-muted)]";
  if (slug === "hr") {
    return <Users className={className} aria-hidden />;
  }
  if (slug === "bozp") {
    return <Shield className={className} aria-hidden />;
  }
  if (slug === "finance") {
    return <Wallet className={className} aria-hidden />;
  }
  if (slug === "akce") {
    return <CalendarDays className={className} aria-hidden />;
  }
  if (slug === "metodika") {
    return <BookOpen className={className} aria-hidden />;
  }
  if (slug === "it") {
    return <Monitor className={className} aria-hidden />;
  }
  return <Newspaper className={className} aria-hidden />;
}

function Cover({ article, className }: { article: NewsCardArticle; className: string }) {
  if (article.coverSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={article.coverSrc} alt="" className={`${className} object-cover bg-[var(--surface-muted)]`} />
    );
  }
  return (
    <div className={`${className} flex items-center justify-center bg-[var(--surface-muted)]`}>
      <CategoryIcon slug={article.categorySlug} />
    </div>
  );
}

function Meta({ article }: { article: NewsCardArticle }) {
  const date = article.publishedAt ?? article.updatedAt;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="outline">{article.categoryName}</Badge>
      {article.isMandatory ? (
        <span className="rounded-full bg-[var(--status-warning-bg)] px-2 py-0.5 text-[length:12px] font-medium leading-4 text-[var(--status-warning)]">
          Povinné
        </span>
      ) : null}
      {article.mandatoryState === "unread" ? (
        <span className="rounded-full bg-[var(--status-danger-bg)] px-2 py-0.5 text-[length:12px] font-medium leading-4 text-[var(--status-danger)]">
          Nepřečteno
        </span>
      ) : null}
      {article.mandatoryState === "read" ? (
        <span className="rounded-full bg-[var(--status-success-bg)] px-2 py-0.5 text-[length:12px] font-medium leading-4 text-[var(--status-success)]">
          Přečteno
        </span>
      ) : null}
      <span className="text-[length:12px] leading-4 text-[var(--text-muted)]">{formatPragueDate(date)}</span>
    </div>
  );
}

function Footer({ article }: { article: NewsCardArticle }) {
  return (
    <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
      {article.tags.map((tag) => (
        <TagChip key={tag.id} href={`/aktuality${tagFilterSearchParams([tag.slug])}`} name={tag.name} />
      ))}
      <Link
        href={`/aktuality/${article.slug}`}
        className="ml-auto text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
      >
        Číst dál
      </Link>
    </div>
  );
}

export function FeaturedNewsCard({ article }: { article: NewsCardArticle }) {
  return (
    <article className="mb-6 overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] md:grid md:grid-cols-2">
      <Link href={`/aktuality/${article.slug}`} className="block min-h-48">
        <Cover article={article} className="aspect-video h-full w-full md:aspect-auto md:min-h-64" />
      </Link>
      <div className="flex h-full flex-col p-4 sm:p-5">
        <Meta article={article} />
        <Link href={`/aktuality/${article.slug}`} className="mt-3 block">
          <h2 className="text-[length:22px] font-[650] leading-[30px] break-words text-[var(--text-primary)]">{article.title}</h2>
          <p className="mt-2 line-clamp-3 text-[length:16px] leading-6 text-[var(--text-muted)]">{article.perex}</p>
        </Link>
        <Footer article={article} />
      </div>
    </article>
  );
}

export function NewsCardGrid({ articles }: { articles: NewsCardArticle[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {articles.map((article) => (
        <li key={article.id} className="h-full">
          <article className="flex h-full flex-col overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)]">
            <Link href={`/aktuality/${article.slug}`} className="block">
              <Cover article={article} className="aspect-video w-full" />
            </Link>
            <div className="flex flex-1 flex-col p-4">
              <Meta article={article} />
              <Link href={`/aktuality/${article.slug}`} className="mt-3 block">
                <h2 className="text-[length:18px] font-semibold leading-[26px] break-words text-[var(--text-primary)]">{article.title}</h2>
                <p className="mt-2 line-clamp-3 text-[length:14px] leading-5 text-[var(--text-muted)]">{article.perex}</p>
              </Link>
              <Footer article={article} />
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}

export function NewsList({ articles }: { articles: NewsCardArticle[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {articles.map((article) => (
        <li key={article.id}>
          <article className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-3 sm:flex-row">
            <Link href={`/aktuality/${article.slug}`} className="block w-full shrink-0 sm:w-48">
              <Cover article={article} className="aspect-video w-full rounded-[var(--radius)]" />
            </Link>
            <div className="flex min-w-0 flex-1 flex-col">
              <Meta article={article} />
              <Link href={`/aktuality/${article.slug}`} className="mt-2 block">
                <h2 className="text-[length:18px] font-semibold leading-[26px] break-words text-[var(--text-primary)]">{article.title}</h2>
                <p className="mt-1 line-clamp-2 text-[length:14px] leading-5 text-[var(--text-muted)]">{article.perex}</p>
              </Link>
              <Footer article={article} />
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}
