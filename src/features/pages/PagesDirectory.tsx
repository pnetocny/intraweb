import Link from "next/link";
import { Archive, Building2, FileText, Gift, Palette } from "lucide-react";
import {
  PAGE_THEME_LABELS,
  PAGE_THEME_ORDER,
  pageExcerpt,
  pageThemeId,
  type PageThemeId,
} from "@/features/pages/page-outline";

export type DirectoryPage = {
  id: string;
  slug: string;
  title: string;
  body: unknown;
};

function ThemeIcon({ theme }: { theme: PageThemeId }) {
  const className = "size-5 text-[var(--brand-primary)]";
  if (theme === "benefity") {
    return <Gift className={className} aria-hidden />;
  }
  if (theme === "brand") {
    return <Palette className={className} aria-hidden />;
  }
  if (theme === "pobocky") {
    return <Building2 className={className} aria-hidden />;
  }
  if (theme === "archiv") {
    return <Archive className={className} aria-hidden />;
  }
  return <FileText className={className} aria-hidden />;
}

export function PagesDirectory({ pages }: { pages: DirectoryPage[] }) {
  const grouped = new Map<PageThemeId, DirectoryPage[]>();
  for (const theme of PAGE_THEME_ORDER) {
    grouped.set(theme, []);
  }
  for (const page of pages) {
    grouped.get(pageThemeId(page.slug))?.push(page);
  }

  return (
    <div className="flex flex-col gap-8">
      {PAGE_THEME_ORDER.map((theme) => {
        const items = grouped.get(theme) ?? [];
        if (items.length === 0) {
          return null;
        }
        return (
          <section key={theme}>
            <h2 className="mb-3 text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">
              {PAGE_THEME_LABELS[theme]}
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2">
              {items.map((page) => (
                <li key={page.id} className="h-full">
                  <Link
                    href={`/stranky/${page.slug}`}
                    className="flex h-full min-w-0 flex-col rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4 hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex size-10 items-center justify-center rounded-[var(--radius)] bg-[var(--surface-muted)]">
                        <ThemeIcon theme={theme} />
                      </span>
                      <p className="break-words text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">
                        {page.title}
                      </p>
                    </div>
                    <p className="mt-3 line-clamp-3 text-[length:14px] leading-5 text-[var(--text-muted)]">
                      {pageExcerpt(page.body, "Otevřete stránku a přečtěte si podrobnosti.")}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
