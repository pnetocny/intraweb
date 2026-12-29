import type { GroupCategory } from "@/generated/prisma/client";

export type GroupCatalogEntry = {
  category: GroupCategory;
  code: string;
  name: string;
};

export const GROUP_CATALOG: GroupCatalogEntry[] = [
  { category: "division", code: "EPA", name: "EPA" },
  { category: "division", code: "DID", name: "DID" },
  { category: "division", code: "GS", name: "G&S" },
  { category: "location", code: "ZLIN_ZA_DVOREM", name: "Zlín, Za Dvorem" },
  { category: "location", code: "ZLIN_ZAMECKA", name: "Zlín, Zámecká" },
  { category: "location", code: "ZLIN_TIC", name: "Zlín, TIC" },
  { category: "location", code: "PRAHA_FLOW", name: "Praha, Flow" },
  { category: "location", code: "BRNO_FIMU", name: "Brno, FIMU" },
  { category: "location", code: "OSTRAVA_SKELET", name: "Ostrava, Skelet" },
  { category: "location", code: "OLOMOUC", name: "Olomouc" },
  { category: "location", code: "PREROV", name: "Přerov" },
  { category: "location", code: "VSETIN", name: "Vsetín" },
  { category: "position", code: "TOP_MANAGEMENT", name: "TopManagement" },
  { category: "position", code: "TEAM_LEADER", name: "TL" },
  { category: "position", code: "EMPLOYEE", name: "Zaměstnanec" },
];

export const LEGACY_GROUP_REMAP: Array<{
  category: GroupCategory;
  fromCode: string;
  toCode: string;
}> = [
  { category: "location", fromCode: "ZLIN", toCode: "ZLIN_ZA_DVOREM" },
  { category: "location", fromCode: "OSTRAVA", toCode: "OSTRAVA_SKELET" },
  { category: "location", fromCode: "BRNO", toCode: "BRNO_FIMU" },
];

export const AUDIENCE_COLUMN_ORDER: GroupCategory[] = ["division", "location", "position"];

export const AUDIENCE_COLUMN_LABELS: Record<GroupCategory, string> = {
  division: "Divize",
  location: "Lokace",
  position: "Role",
};

export function catalogSortIndex(category: string, code: string): number {
  const index = GROUP_CATALOG.findIndex((entry) => entry.category === category && entry.code === code);
  return index === -1 ? GROUP_CATALOG.length + 1 : index;
}

export function summarizeAudienceSelection(
  selected: Array<{ category: string; name: string }>,
): string {
  const divisions = selected.filter((item) => item.category === "division").map((item) => item.name);
  const locations = selected.filter((item) => item.category === "location").map((item) => item.name);
  const positions = selected.filter((item) => item.category === "position").map((item) => item.name);

  if (divisions.length === 0 && locations.length === 0 && positions.length === 0) {
    return "Uvidí: všichni zaměstnanci";
  }

  const parts: string[] = [];
  if (positions.length > 0) {
    parts.push(positions.join(" nebo "));
  }
  if (divisions.length > 0) {
    parts.push(`z divize ${divisions.join(" nebo ")}`);
  }
  if (locations.length > 0) {
    parts.push(`v lokacích ${locations.join(" nebo ")}`);
  }
  return `Uvidí: ${parts.join(" ")}`;
}
