export const instant = false;

import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionHeroBanner } from "@/components/shared/SectionHeroBanner";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listReaderForms } from "@/features/forms/form-service";

export default async function FormsOverviewPage() {
  const user = await requirePortalUser();
  await requireEnabledModule("documents");
  const forms = await listReaderForms(user);

  return (
    <div className="min-w-0">
      <SectionHeroBanner sectionKey="forms" />
      <PageHeader title="Formuláře" description="Interní formuláře, průzkumy a žádosti, které můžete vyplnit." />
      {forms.length === 0 ? (
        <EmptyState title="Žádné formuláře" description="Zatím tu nejsou žádné formuláře k vyplnění." />
      ) : (
        <ul className="flex flex-col gap-3">
          {forms.map((form) => (
            <li key={form.id}>
              <Link
                href={`/formulare/${form.slug}`}
                className="block rounded-[var(--radius)] border border-[var(--border)] px-4 py-3 hover:bg-[var(--surface-muted)]"
              >
                {form.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
