import type { ModuleKey } from "@/lib/module-keys";
import { HOME_HERO_ENTITY_ID, type HeroPosition } from "@/lib/hero-config";

export const SECTION_HERO_CATALOG = [
  {
    key: "home",
    label: "Domů",
    href: "/",
    moduleKey: "dashboard" as ModuleKey,
    entityId: HOME_HERO_ENTITY_ID,
  },
  {
    key: "news",
    label: "Aktuality",
    href: "/aktuality",
    moduleKey: "news" as ModuleKey,
    entityId: "00000000-0000-4000-8000-000000000101",
  },
  {
    key: "pages",
    label: "Stránky",
    href: "/stranky",
    moduleKey: null,
    entityId: "00000000-0000-4000-8000-000000000102",
  },
  {
    key: "documents",
    label: "Dokumenty",
    href: "/dokumenty",
    moduleKey: "documents" as ModuleKey,
    entityId: "00000000-0000-4000-8000-000000000103",
  },
  {
    key: "forms",
    label: "Formuláře",
    href: "/formulare",
    moduleKey: "documents" as ModuleKey,
    entityId: "00000000-0000-4000-8000-000000000104",
  },
  {
    key: "people",
    label: "Lidé",
    href: "/lide",
    moduleKey: "people" as ModuleKey,
    entityId: "00000000-0000-4000-8000-000000000105",
  },
  {
    key: "organization",
    label: "Organizace",
    href: "/lide/organizace",
    moduleKey: "people" as ModuleKey,
    entityId: "00000000-0000-4000-8000-000000000106",
  },
  {
    key: "attendance",
    label: "Docházka",
    href: "/dochazka",
    moduleKey: "attendance" as ModuleKey,
    entityId: "00000000-0000-4000-8000-000000000107",
  },
  {
    key: "calendar",
    label: "Kalendář",
    href: "/kalendar",
    moduleKey: "calendar" as ModuleKey,
    entityId: "00000000-0000-4000-8000-000000000108",
  },
  {
    key: "merch",
    label: "Merch",
    href: "/merch",
    moduleKey: "merch" as ModuleKey,
    entityId: "00000000-0000-4000-8000-000000000109",
  },
  {
    key: "chatbot",
    label: "AI Chatbot",
    href: "/asistent",
    moduleKey: "chatbot" as ModuleKey,
    entityId: "00000000-0000-4000-8000-000000000110",
  },
  {
    key: "help",
    label: "Nápověda",
    href: "/napoveda",
    moduleKey: null,
    entityId: "00000000-0000-4000-8000-000000000111",
  },
] as const;

export type SectionHeroMeta = (typeof SECTION_HERO_CATALOG)[number];
export type SectionHeroKey = SectionHeroMeta["key"];

export const SECTION_HERO_KEYS: readonly SectionHeroKey[] = SECTION_HERO_CATALOG.map((item) => item.key);

const BY_KEY = new Map<string, SectionHeroMeta>(SECTION_HERO_CATALOG.map((item) => [item.key, item]));
const BY_ENTITY_ID = new Map<string, SectionHeroMeta>(
  SECTION_HERO_CATALOG.map((item) => [item.entityId.toLowerCase(), item]),
);

export function isSectionHeroKey(value: unknown): value is SectionHeroKey {
  return typeof value === "string" && BY_KEY.has(value);
}

export function getSectionHeroMeta(key: SectionHeroKey): SectionHeroMeta {
  const found = BY_KEY.get(key);
  if (!found) {
    throw new Error(`Neznámá sekce hero banneru: ${key}`);
  }
  return found;
}

export function getSectionHeroByEntityId(entityId: string | null | undefined): SectionHeroMeta | null {
  if (!entityId) {
    return null;
  }
  return BY_ENTITY_ID.get(entityId.toLowerCase()) ?? null;
}

export type SectionHeroSettings = {
  key: SectionHeroKey;
  label: string;
  href: string;
  entityId: string;
  enabled: boolean;
  mediaId: string | null;
  url: string | null;
  heightPx: number;
  position: HeroPosition;
  alt: string | null;
  title: string | null;
  subtitle: string | null;
};
