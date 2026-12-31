export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { SectionHeroBanner } from "@/components/shared/SectionHeroBanner";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { prisma } from "@/lib/db";
import { compareDirectoryPeople, formatDirectoryName } from "@/lib/people-directory";

export default async function OrganizationPage() {
  await requirePortalUser();
  await requireEnabledModule("people");
  const people = await prisma.user.findMany({
    where: { isActive: true },
    include: { groups: { include: { group: true } } },
  });
  people.sort(compareDirectoryPeople);

  const divisions = new Map<string, typeof people>();
  for (const person of people) {
    const division = person.groups.find((membership) => membership.group.category === "division")?.group.name ?? "Bez divize";
    const current = divisions.get(division) ?? [];
    current.push(person);
    divisions.set(division, current);
  }

  return (
    <div className="min-w-0">
      <SectionHeroBanner sectionKey="organization" />
      <PageHeader title="Organizace" description="Lidé seskupení podle divize." />
      <div className="grid gap-4 md:grid-cols-2">
        {[...divisions.entries()].map(([division, members]) => (
          <section key={division} className="rounded-[var(--radius)] border border-[var(--border)] p-4">
            <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">{division}</h2>
            <ul className="mt-3 flex flex-col gap-2">
              {members.map((person) => (
                <li key={person.id} className="text-[length:14px] text-[var(--text-primary)]">
                  {formatDirectoryName(person)}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
