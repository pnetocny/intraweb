export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePortalUser } from "@/lib/portal-access";
import { getReaderPageBySlug, getReaderParentPage, listReaderChildPages } from "@/features/pages/page-service";
import { extractPageOutline } from "@/features/pages/page-outline";
import { PageOutlineNav } from "@/features/pages/PageOutlineNav";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import { PageChildrenGrid } from "@/features/pages/PagesDirectory";

export default async function StaticPageDetail({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requirePortalUser();
  const { slug } = await params;
  const page = await getReaderPageBySlug(user, slug);
  if (!page) {
    notFound();
  }
  const outline = extractPageOutline(page.body);
  const [children, parent] = await Promise.all([
    listReaderChildPages(user, page.id),
    getReaderParentPage(user, page.parentId),
  ]);
  const showChildren = page.isHub || children.length > 0;

  return (
    <div className="min-w-0 lg:grid lg:grid-cols-[minmax(0,var(--article-max))_minmax(180px,240px)] lg:items-start lg:gap-8">
      <article className="min-w-0 max-w-[var(--article-max)]">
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
        <PageHeader title={page.title} />
        <div className="lg:hidden">
          <PageOutlineNav items={outline} />
        </div>
        <BlockNoteRenderer body={page.body} />
        {showChildren ? <PageChildrenGrid pages={children} /> : null}
      </article>
      <div className="hidden lg:block">
        <PageOutlineNav items={outline} />
      </div>
    </div>
  );
}
