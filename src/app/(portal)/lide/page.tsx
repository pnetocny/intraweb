export const instant = false;

import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { prisma } from "@/lib/db";

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requirePortalUser();
  await requireEnabledModule("people");
  const { q } = await searchParams;
  const query = q?.trim() ?? "";
  const people = await prisma.user.findMany({
    where: {
      isActive: true,
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              { email: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { name: "asc" },
    include: { groups: { include: { group: true } } },
  });

  return (
    <div>
      <PageHeader title="Lidé" description="Adresář zaměstnanců." />
      {people.length === 0 ? (
        <EmptyState title="Adresář je prázdný" description="Zatím tu nejsou žádní lidé k zobrazení." />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {people.map((person) => (
            <li key={person.id} className="rounded-[var(--radius)] border border-[var(--border)] px-4 py-3">
              <p className="font-semibold text-[var(--text-primary)]">{person.name}</p>
              <p className="text-[length:14px] text-[var(--text-muted)]">{person.email}</p>
              <p className="mt-1 text-[length:12px] text-[var(--text-muted)]">
                {person.groups.map((membership) => membership.group.name).join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
