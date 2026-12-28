export const instant = false;

import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePortalUser } from "@/lib/portal-access";
import { listReaderPages } from "@/features/pages/page-service";

export default async function PagesIndexPage() {
  const user = await requirePortalUser();
  const pages = await listReaderPages(user);

  return (
    <div>
      <PageHeader title="Stránky" description="Statické stránky intrawebu." />
      {pages.length === 0 ? (
        <EmptyState title="Žádné stránky" description="Zatím tu nejsou žádné publikované stránky ve vaší audience." />
      ) : (
        <ul className="flex flex-col gap-3">
          {pages.map((page) => (
            <li key={page.id}>
              <Link
                href={`/stranky/${page.slug}`}
                className="block rounded-[var(--radius)] border border-[var(--border)] px-4 py-3 hover:bg-[var(--surface-muted)]"
              >
                {page.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
