export const EDITOR_PERMISSION_MODULES = ["news", "pages", "documents", "forms", "merch"] as const;

export type EditorPermissionModule = (typeof EDITOR_PERMISSION_MODULES)[number];

export const EDITOR_PERMISSION_MODULE_LABELS: Record<EditorPermissionModule, string> = {
  news: "Aktuality",
  pages: "Stránky",
  documents: "Dokumenty",
  forms: "Formuláře",
  merch: "Merch",
};

export const EDITOR_PERMISSION_ACTIONS = [
  "canView",
  "canCreate",
  "canEdit",
  "canPublish",
  "canDelete",
  "canManage",
  "canMarkMandatory",
  "canViewReceipts",
] as const;

export type EditorPermissionAction = (typeof EDITOR_PERMISSION_ACTIONS)[number];

export const EDITOR_PERMISSION_ACTION_LABELS: Record<EditorPermissionAction, string> = {
  canView: "Zobrazit",
  canCreate: "Vytvořit",
  canEdit: "Upravit",
  canPublish: "Publikovat",
  canDelete: "Smazat",
  canManage: "Spravovat",
  canMarkMandatory: "Povinné čtení",
  canViewReceipts: "Kontrola čtení",
};

export function isEditorPermissionModule(value: string): value is EditorPermissionModule {
  return (EDITOR_PERMISSION_MODULES as readonly string[]).includes(value);
}

export const CATEGORY_COLOR_TOKENS = [
  "primary",
  "secondary",
  "accent",
  "info",
  "success",
  "warning",
  "danger",
  "muted",
] as const;

export type CategoryColorToken = (typeof CATEGORY_COLOR_TOKENS)[number];

export const CATEGORY_COLOR_LABELS: Record<CategoryColorToken, string> = {
  primary: "Primární",
  secondary: "Sekundární",
  accent: "Akcent",
  info: "Informace",
  success: "Úspěch",
  warning: "Upozornění",
  danger: "Důraz",
  muted: "Tlumená",
};

export function isCategoryColorToken(value: string): value is CategoryColorToken {
  return (CATEGORY_COLOR_TOKENS as readonly string[]).includes(value);
}

export function categoryColorClass(token: string): string {
  if (token === "secondary") {
    return "bg-[var(--brand-secondary)]";
  }
  if (token === "accent") {
    return "bg-[var(--brand-accent)]";
  }
  if (token === "info") {
    return "bg-[var(--status-info)]";
  }
  if (token === "success") {
    return "bg-[var(--status-success)]";
  }
  if (token === "warning") {
    return "bg-[var(--status-warning)]";
  }
  if (token === "danger") {
    return "bg-[var(--status-danger)]";
  }
  if (token === "muted") {
    return "bg-[var(--text-muted)]";
  }
  return "bg-[var(--brand-primary)]";
}
