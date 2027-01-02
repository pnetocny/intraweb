import {
  compareManagedItems,
  parseManageSort,
  parseManageStatusTab,
  statusForManageTab,
  type ManageSort,
  type ManageStatusTab,
} from "@/lib/content-status";
import { firstSearchParam } from "@/lib/content-query";
import { parseTagSlugs } from "@/lib/tag-query";

export type ManageListQuery = {
  tab: ManageStatusTab;
  trash: boolean;
  query: string;
  categorySlug: string;
  tagSlugs: string[];
  mandatoryOnly: boolean;
  pollsOnly: boolean;
  fileType: string;
  sort: ManageSort;
};

export function parseManageListQuery(params: {
  stav?: string | string[];
  kos?: string | string[];
  q?: string | string[];
  kategorie?: string | string[];
  tag?: string | string[];
  povinne?: string | string[];
  ankety?: string | string[];
  typ?: string | string[];
  razeni?: string | string[];
}): ManageListQuery {
  const tab = parseManageStatusTab(firstSearchParam(params.stav), firstSearchParam(params.kos) === "1");
  return {
    tab,
    trash: tab === "kos",
    query: firstSearchParam(params.q),
    categorySlug: firstSearchParam(params.kategorie),
    tagSlugs: parseTagSlugs(params.tag),
    mandatoryOnly: firstSearchParam(params.povinne) === "1",
    pollsOnly: firstSearchParam(params.ankety) === "1",
    fileType: firstSearchParam(params.typ).toUpperCase(),
    sort: parseManageSort(firstSearchParam(params.razeni)),
  };
}

export function countManageTabs<T extends { status: string }>(
  active: T[],
  trashCount: number,
): Record<ManageStatusTab, number> {
  return {
    vse: active.length,
    publikovane: active.filter((item) => item.status === "PUBLISHED").length,
    koncepty: active.filter((item) => item.status === "DRAFT").length,
    archiv: active.filter((item) => item.status === "ARCHIVED").length,
    kos: trashCount,
  };
}

export function filterManagedByTab<T extends { status: string }>(items: T[], tab: ManageStatusTab): T[] {
  const status = statusForManageTab(tab);
  if (!status) {
    return items;
  }
  return items.filter((item) => item.status === status);
}

export function matchesQuery(haystack: string, query: string): boolean {
  if (!query) {
    return true;
  }
  return haystack.toLocaleLowerCase("cs-CZ").includes(query.toLocaleLowerCase("cs-CZ"));
}

export function sortManagedItems<
  T extends {
    title: string;
    updatedAt: Date;
    publishedAt?: Date | null;
    createdAt?: Date;
    sortOrder?: number;
  },
>(items: T[], sort: ManageSort): T[] {
  return [...items].sort((left, right) => compareManagedItems(left, right, sort));
}

export const MANAGE_SORT_OPTIONS = [
  { value: "nejnovejsi", label: "Nejnovější" },
  { value: "nejstarsi", label: "Nejstarší" },
  { value: "nazev", label: "Název A–Z" },
  { value: "nazev-desc", label: "Název Z–A" },
  { value: "uprava", label: "Poslední úprava" },
  { value: "publikovano", label: "Publikováno" },
  { value: "vytvoreno", label: "Vytvořeno" },
];

export const PAGE_MANAGE_SORT_OPTIONS = [
  { value: "poradi", label: "Pořadí ve stromu" },
  ...MANAGE_SORT_OPTIONS,
];
