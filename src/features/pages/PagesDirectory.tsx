import Link from "next/link";
import { Archive, Building2, FileText, Gift, Palette } from "lucide-react";
import {
  PAGE_THEME_LABELS,
  pageExcerpt,
  pageThemeId,
  type PageThemeId,
} from "@/features/pages/page-outline";
import { comparePagesByOrder } from "@/features/pages/page-tree";
import { parseHeroPosition, type HeroPosition } from "@/lib/hero-config";

const CARD_OBJECT_POSITION: Record<HeroPosition, string> = {
  top: "object-top",
  center: "object-center",
  bottom: "object-bottom",
};

export type DirectoryPage = {
  id: string;
  slug: string;
  title: string;
  body: unknown;
  parentId: string | null;
  sortOrder: number;
  isHub: boolean;
  heroMediaId?: string | null;
  heroPosition?: string | null;
  heroAlt?: string | null;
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

function childCountLabel(count: number): string {
  if (count === 1) {
    return "1 podstránka";
  }
  if (count >= 2 && count <= 4) {
    return `${count} podstránky`;
  }
  return `${count} podstránek`;
}

export function PagesDirectory({ pages }: { pages: DirectoryPage[] }) {
  const accessibleIds = new Set(pages.map((page) => page.id));
  const childrenByParent = new Map<string, DirectoryPage[]>();
  for (const page of pages) {
    if (page.parentId && accessibleIds.has(page.parentId)) {
      const list = childrenByParent.get(page.parentId) ?? [];
      list.push(page);
      childrenByParent.set(page.parentId, list);
    }
  }
  const roots = pages
    .filter((page) => !page.parentId || !accessibleIds.has(page.parentId))
    .sort(comparePagesByOrder);

  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {roots.map((page) => {
        const theme = pageThemeId(page.slug);
        const children = [...(childrenByParent.get(page.id) ?? [])].sort(comparePagesByOrder);
        const showHub = page.isHub || children.length > 0;
        const heroPos = parseHeroPosition(page.heroPosition, "center");
        return (
          <li key={page.id} className="h-full">
            <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)]">
              <Link
                href={`/stranky/${page.slug}`}
                className="flex min-w-0 flex-col hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
              >
                {page.heroMediaId ? (
                  <div className="h-28 w-full overflow-hidden border-b border-[var(--border)] bg-[var(--surface-muted)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/v1/media/${page.heroMediaId}`}
                      alt={page.heroAlt?.trim() || page.title}
                      className={`h-full w-full object-cover ${CARD_OBJECT_POSITION[heroPos]}`}
                    />
                  </div>
                ) : null}
                <div className="flex min-w-0 flex-col p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-[var(--radius)] bg-[var(--surface-muted)]">
                      <ThemeIcon theme={theme} />
                    </span>
                    <div className="min-w-0">
                      <p className="break-words text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">
                        {page.title}
                      </p>
                      <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">{PAGE_THEME_LABELS[theme]}</p>
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-3 text-[length:14px] leading-5 text-[var(--text-muted)]">
                    {pageExcerpt(page.body, "Otevřete stránku a přečtěte si podrobnosti.")}
                  </p>
                </div>
              </Link>
              {showHub ? (
                <div className="mx-4 mb-4 border-t border-[var(--border)] pt-3">
                  <p className="text-[length:13px] font-semibold text-[var(--text-primary)]">
                    {children.length > 0 ? childCountLabel(children.length) : "Rozcestník"}
                  </p>
                  {children.length > 0 ? (
                    <ul className="mt-2 flex flex-col gap-1">
                      {children.map((child) => (
                        <li key={child.id}>
                          <Link
                            href={`/stranky/${child.slug}`}
                            title={child.title}
                            className="block truncate text-[length:14px] text-[var(--brand-primary)] underline-offset-4 hover:underline"
                          >
                            {child.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-[length:13px] text-[var(--text-muted)]">Zatím tu nejsou žádné dostupné podstránky.</p>
                  )}
                </div>
              ) : null}
            </article>
          </li>
        );
      })}
    </ul>
  );
}

export function PageChildrenGrid({ pages }: { pages: DirectoryPage[] }) {
  const ordered = [...pages].sort(comparePagesByOrder);
  if (ordered.length === 0) {
    return null;
  }
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">Podstránky</h2>
      <ul className="grid gap-4 sm:grid-cols-2">
        {ordered.map((page) => (
          <li key={page.id}>
            <Link
              href={`/stranky/${page.slug}`}
              title={page.title}
              className="flex h-full min-w-0 flex-col rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4 hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
            >
              <p className="truncate text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">{page.title}</p>
              <p className="mt-2 line-clamp-3 text-[length:14px] leading-5 text-[var(--text-muted)]">
                {pageExcerpt(page.body, "Otevřete podstránku a přečtěte si podrobnosti.")}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
