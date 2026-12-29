export const QUICK_LINK_ICON_NAMES = [
  "Gift",
  "ScrollText",
  "Palette",
  "Clock3",
  "LifeBuoy",
  "CalendarDays",
  "Link2",
  "FileText",
  "BookOpen",
  "Users",
  "Shield",
  "Newspaper",
  "Building2",
  "Heart",
  "Briefcase",
  "Globe",
  "Shirt",
  "Home",
] as const;

export type QuickLinkIconName = (typeof QUICK_LINK_ICON_NAMES)[number];

export const QUICK_LINK_ICON_LABELS: Record<QuickLinkIconName, string> = {
  Gift: "Dárek",
  ScrollText: "Předpis",
  Palette: "Paleta",
  Clock3: "Docházka",
  LifeBuoy: "Podpora",
  CalendarDays: "Kalendář",
  Link2: "Odkaz",
  FileText: "Dokument",
  BookOpen: "Kniha",
  Users: "Lidé",
  Shield: "Štít",
  Newspaper: "Aktuality",
  Building2: "Budova",
  Heart: "Srdce",
  Briefcase: "Práce",
  Globe: "Web",
  Shirt: "Merch",
  Home: "Domů",
};

export function parseQuickLinkIcon(value: unknown): QuickLinkIconName | null {
  if (typeof value !== "string") {
    return null;
  }
  return (QUICK_LINK_ICON_NAMES as readonly string[]).includes(value) ? (value as QuickLinkIconName) : null;
}
