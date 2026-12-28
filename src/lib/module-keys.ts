export const MODULE_KEYS = [
  "dashboard",
  "news",
  "documents",
  "people",
  "attendance",
  "calendar",
  "merch",
  "chatbot",
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

export const MODULE_LABELS: Record<ModuleKey, string> = {
  dashboard: "Domů / Dashboard",
  news: "Aktuality / Blog",
  documents: "Dokumenty / Formuláře",
  people: "Lidé / Organizace",
  attendance: "Docházka",
  calendar: "Kalendář",
  merch: "Merch e-shop",
  chatbot: "AI Chatbot",
};

export function isModuleKey(value: string): value is ModuleKey {
  return (MODULE_KEYS as readonly string[]).includes(value);
}
