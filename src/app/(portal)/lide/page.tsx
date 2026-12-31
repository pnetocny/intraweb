export const instant = false;

import { Suspense } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionHeroBanner } from "@/components/shared/SectionHeroBanner";
import { buttonVariants } from "@/components/ui/button";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { PeopleDirectory, type PeopleCard } from "@/features/people/PeopleDirectory";
import { PeopleViewToggle } from "@/features/people/PeopleViewToggle";
import { ContentFilterBar } from "@/features/taxonomy/ContentFilterBar";
import { firstSearchParam } from "@/lib/content-query";
import { GROUP_CATALOG } from "@/lib/group-catalog";
import { prisma } from "@/lib/db";
import {
  compareDirectoryPeople,
  formatDirectoryName,
  parsePeopleDirectoryView,
  safeDirectoryImage,
} from "@/lib/people-directory";
import { getPeopleDirectoryView } from "@/lib/people-settings";
import { isUuid } from "@/lib/uuid";

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    divize?: string | string[];
    lokace?: string | string[];
    role?: string | string[];
    tym?: string | string[];
    nadrizeny?: string | string[];
    zobrazeni?: string | string[];
  }>;
}) {
  await requirePortalUser();
  await requireEnabledModule("people");
  const params = await searchParams;
  const query = firstSearchParam(params.q);
  const division = firstSearchParam(params.divize);
  const location = firstSearchParam(params.lokace);
  const role = firstSearchParam(params.role);
  const team = firstSearchParam(params.tym);
  const managerId = firstSearchParam(params.nadrizeny);
  const defaultView = await getPeopleDirectoryView();
  const view = parsePeopleDirectoryView(firstSearchParam(params.zobrazeni)) ?? defaultView;
  const people = await prisma.user.findMany({
    where: { isActive: true },
    include: { groups: { include: { group: true } }, manager: true },
  });
  const teams = [...new Set(people.map((person) => person.team?.trim()).filter((value): value is string => Boolean(value)))].sort(
    (left, right) => left.localeCompare(right, "cs"),
  );

  const queryLower = query.toLocaleLowerCase("cs-CZ");
  const filtered = people
    .filter((person) => {
      const groups = person.groups.map((membership) => membership.group);
      if (division && !groups.some((group) => group.category === "division" && group.code === division)) {
        return false;
      }
      if (location && !groups.some((group) => group.category === "location" && group.code === location)) {
        return false;
      }
      if (role && !groups.some((group) => group.category === "position" && group.code === role)) {
        return false;
      }
      if (team && person.team !== team) {
        return false;
      }
      if (managerId && isUuid(managerId) && person.id !== managerId && person.managerId !== managerId) {
        return false;
      }
      if (!queryLower) {
        return true;
      }
      const haystack = [
        person.name,
        person.lastName,
        person.firstName,
        formatDirectoryName(person),
        person.email,
        person.team,
        person.jobTitle,
        person.phone,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("cs-CZ");
      return haystack.includes(queryLower);
    })
    .sort(compareDirectoryPeople);

  const cards: PeopleCard[] = filtered.map((person) => {
    const groups = person.groups.map((membership) => membership.group);
    return {
      id: person.id,
      name: person.name,
      displayName: formatDirectoryName(person),
      email: person.email,
      image: safeDirectoryImage(person.image),
      lastName: person.lastName,
      firstName: person.firstName,
      team: person.team,
      jobTitle: person.jobTitle,
      phone: person.phone,
      managerId: person.managerId,
      managerName: person.manager ? formatDirectoryName(person.manager) : null,
      position: groups.find((group) => group.category === "position")?.name ?? null,
      division: groups.find((group) => group.category === "division")?.name ?? null,
      location: groups.find((group) => group.category === "location")?.name ?? null,
    };
  });
  const hasFilters = Boolean(query || division || location || role || team || managerId);

  return (
    <div className="min-w-0">
      <SectionHeroBanner sectionKey="people" />
      <PageHeader title="Lidé" description="Adresář kolegů s divizí, týmem, pobočkou a kontaktem." />
      <Suspense fallback={null}>
        <PeopleViewToggle defaultView={defaultView} currentView={view} />
        <ContentFilterBar
          searchPlaceholder="Hledat podle jména, e-mailu, týmu nebo telefonu"
          tags={[]}
          extraSelects={[
            {
              name: "divize",
              label: "Divize",
              options: GROUP_CATALOG.filter((entry) => entry.category === "division").map((entry) => ({
                value: entry.code,
                label: entry.name,
              })),
            },
            {
              name: "lokace",
              label: "Lokace",
              options: GROUP_CATALOG.filter((entry) => entry.category === "location").map((entry) => ({
                value: entry.code,
                label: entry.name,
              })),
            },
            {
              name: "role",
              label: "Role",
              options: GROUP_CATALOG.filter((entry) => entry.category === "position").map((entry) => ({
                value: entry.code,
                label: entry.name,
              })),
            },
            {
              name: "tym",
              label: "Tým",
              options: teams.map((value) => ({ value, label: value })),
            },
          ]}
        />
      </Suspense>
      {cards.length === 0 ? (
        <EmptyState
          title={hasFilters ? "Žádní kolegové neodpovídají filtru" : "Adresář je prázdný"}
          description={
            hasFilters
              ? "Zkuste upravit hledání, divizi, lokaci, roli nebo tým."
              : "Zatím tu nejsou žádní lidé k zobrazení."
          }
          action={
            hasFilters ? (
              <Link href="/lide" className={buttonVariants({ variant: "outline" })}>
                Zrušit filtry
              </Link>
            ) : undefined
          }
        />
      ) : (
        <PeopleDirectory people={cards} view={view} highlightedId={isUuid(managerId) ? managerId : undefined} />
      )}
    </div>
  );
}
