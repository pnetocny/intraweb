export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { HeroBanner } from "@/components/shared/HeroBanner";
import { requirePortalUser } from "@/lib/portal-access";
import { getReaderPageBySlug, getReaderParentPage, listReaderChildPages } from "@/features/pages/page-service";
import { extractPageOutline } from "@/features/pages/page-outline";
import { PageOutlineNav } from "@/features/pages/PageOutlineNav";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import { PageChildrenGrid } from "@/features/pages/PagesDirectory";
import { resolveDocumentListsForBody } from "@/features/documents/document-service";
import {
  DEFAULT_HOME_HERO_HEIGHT_PX,
  DEFAULT_PAGE_HERO_HEIGHT_PX,
  parseHeroHeightPx,
  parseHeroPosition,
} from "@/lib/hero-config";

export default async function StaticPageDetail({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requirePortalUser();
  const { slug } = await params;
  const page = await getReaderPageBySlug(user, slug);
  if (!page) {
    notFound();
  }
  const outline = extractPageOutline(page.body);
  const [children, parent, documentLists] = await Promise.all([
    listReaderChildPages(user, page.id),
    getReaderParentPage(user, page.parentId),
    resolveDocumentListsForBody(user, page.body),
  ]);
  const showChildren = page.isHub || children.length > 0;
  const defaultHeroHeight = showChildren ? DEFAULT_HOME_HERO_HEIGHT_PX : DEFAULT_PAGE_HERO_HEIGHT_PX;
  const heroHeight = parseHeroHeightPx(page.heroHeightPx, defaultHeroHeight) ?? defaultHeroHeight;
  const heroPosition = parseHeroPosition(page.heroPosition, "center");

  return (
    <div className="min-w-0">
      {page.heroMediaId ? (
        <HeroBanner
          src={`/api/v1/media/${page.heroMediaId}`}
          heightPx={heroHeight}
          position={heroPosition}
          alt={page.heroAlt ?? page.title}
          title={page.heroTitle}
          subtitle={page.heroSubtitle}
          className="mb-4"
        />
      ) : null}
      <p className="mb-4 flex flex-wrap gap-3">
        <Link
          href="/stranky"
          className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Zpět na přehled stránek
        </Link>
        {parent ? (
          <Link
            href={`/stranky/${parent.slug}`}
            className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
          >
            Zpět na {parent.title}
          </Link>
        ) : null}
      </p>
      <div className="min-w-0 lg:grid lg:grid-cols-[minmax(0,var(--article-max))_minmax(200px,260px)] lg:items-start lg:gap-8">
        <article className="min-w-0 max-w-[var(--article-max)]">
          <PageHeader title={page.title} />
          <div className="lg:hidden">
            <PageOutlineNav items={outline} />
          </div>
          <BlockNoteRenderer body={page.body} documentLists={documentLists} />
          {showChildren ? <PageChildrenGrid pages={children} /> : null}
        </article>
        <aside className="hidden lg:sticky lg:top-[calc(var(--topbar-height)+16px)] lg:block lg:self-start">
          <PageOutlineNav items={outline} />
        </aside>
      </div>
    </div>
  );
}
