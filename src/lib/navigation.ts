import { hasEditorPermission, type AccessUser } from "@/lib/permissions";
import { MODULE_KEYS, type ModuleKey } from "@/lib/module-keys";

export type NavItem = {
  id: string;
  label: string;
  href: string;
  moduleKey?: ModuleKey;
  children?: NavItem[];
  title?: string;
};

export type BottomBarItem = {
  id: string;
  label: string;
  href: string;
  moduleKey?: ModuleKey;
};

export type ReaderPageNavLink = {
  id: string;
  slug: string;
  title: string;
};

const MODULE_NAV: NavItem[] = [
  { id: "dashboard", label: "Domů", href: "/", moduleKey: "dashboard" },
  { id: "news", label: "Aktuality", href: "/aktuality", moduleKey: "news" },
  { id: "pages", label: "Stránky", href: "/stranky" },
  {
    id: "documents",
    label: "Dokumenty",
    href: "/dokumenty",
    moduleKey: "documents",
    children: [
      { id: "documents-library", label: "Knihovna", href: "/dokumenty", moduleKey: "documents" },
      { id: "documents-forms", label: "Formuláře", href: "/dokumenty/formulare", moduleKey: "documents" },
    ],
  },
  {
    id: "people",
    label: "Lidé",
    href: "/lide",
    moduleKey: "people",
    children: [
      { id: "people-directory", label: "Adresář", href: "/lide", moduleKey: "people" },
      { id: "people-org", label: "Organizace", href: "/lide/organizace", moduleKey: "people" },
    ],
  },
  { id: "attendance", label: "Docházka", href: "/dochazka", moduleKey: "attendance" },
  { id: "calendar", label: "Kalendář", href: "/kalendar", moduleKey: "calendar" },
  {
    id: "merch",
    label: "Merch",
    href: "/merch",
    moduleKey: "merch",
    children: [
      { id: "merch-catalog", label: "Katalog", href: "/merch", moduleKey: "merch" },
      { id: "merch-orders", label: "Moje objednávky", href: "/merch/moje-objednavky", moduleKey: "merch" },
    ],
  },
  { id: "chatbot", label: "AI Chatbot", href: "/asistent", moduleKey: "chatbot" },
];

const MANAGEMENT_CHILDREN: Array<NavItem & { editorModule: ModuleKey }> = [
  { id: "manage-news", label: "Aktuality", href: "/sprava/aktuality", editorModule: "news", moduleKey: "news" },
  { id: "manage-documents", label: "Dokumenty", href: "/sprava/dokumenty", editorModule: "documents", moduleKey: "documents" },
  { id: "manage-people", label: "Lidé", href: "/sprava/lide", editorModule: "people", moduleKey: "people" },
  { id: "manage-merch", label: "Merch", href: "/sprava/merch", editorModule: "merch", moduleKey: "merch" },
  { id: "manage-attendance", label: "Docházka", href: "/sprava/dochazka", editorModule: "attendance", moduleKey: "attendance" },
  { id: "manage-calendar", label: "Kalendář", href: "/sprava/kalendar", editorModule: "calendar", moduleKey: "calendar" },
];

const SETTINGS_NAV: NavItem = {
  id: "settings",
  label: "Nastavení aplikace",
  href: "/nastaveni/moduly",
  children: [
    { id: "settings-modules", label: "Moduly", href: "/nastaveni/moduly" },
    { id: "settings-users", label: "Uživatelé a skupiny", href: "/nastaveni/uzivatele" },
    { id: "settings-permissions", label: "Oprávnění editorů", href: "/nastaveni/opravneni" },
    { id: "settings-appearance", label: "Vzhled", href: "/nastaveni/vzhled" },
    { id: "settings-quick-links", label: "Rychlé odkazy", href: "/nastaveni/rychle-odkazy" },
    { id: "settings-integrations", label: "Integrace", href: "/nastaveni/integrace" },
    { id: "settings-audit", label: "Audit", href: "/nastaveni/audit" },
    { id: "settings-tags", label: "Štítky", href: "/nastaveni/stitky" },
    { id: "settings-mandatory", label: "Povinné čtení", href: "/nastaveni/povinne-cteni" },
  ],
};

const BOTTOM_BAR_PREFERRED: Array<{ moduleKey: ModuleKey; label: string; href: string }> = [
  { moduleKey: "dashboard", label: "Domů", href: "/" },
  { moduleKey: "news", label: "Aktuality", href: "/aktuality" },
  { moduleKey: "people", label: "Lidé", href: "/lide" },
];

const BOTTOM_BAR_FALLBACK: Array<{ moduleKey: ModuleKey; label: string; href: string }> = [
  { moduleKey: "documents", label: "Dokumenty", href: "/dokumenty" },
  { moduleKey: "attendance", label: "Docházka", href: "/dochazka" },
  { moduleKey: "calendar", label: "Kalendář", href: "/kalendar" },
  { moduleKey: "merch", label: "Merch", href: "/merch" },
];

function isModuleVisible(moduleKey: ModuleKey | undefined, enabledModules: ReadonlySet<ModuleKey>): boolean {
  if (!moduleKey) {
    return true;
  }
  return enabledModules.has(moduleKey);
}

function canManageModule(user: AccessUser, moduleKey: ModuleKey): boolean {
  if (user.role === "ADMIN") {
    return true;
  }
  return hasEditorPermission(user, moduleKey, "canView") || hasEditorPermission(user, moduleKey, "canManage");
}

export function pageNavChildren(pages: readonly ReaderPageNavLink[]): NavItem[] {
  return pages.map((page) => ({
    id: `page-${page.id}`,
    label: page.title,
    title: page.title,
    href: `/stranky/${page.slug}`,
  }));
}

export function buildSidebarNav(
  user: AccessUser,
  enabledModuleKeys: readonly ModuleKey[],
  pageLinks: readonly ReaderPageNavLink[] = [],
): NavItem[] {
  const enabledModules = new Set(enabledModuleKeys);
  const items: NavItem[] = [];

  for (const item of MODULE_NAV) {
    if (!isModuleVisible(item.moduleKey, enabledModules)) {
      continue;
    }
    if (item.id === "pages") {
      const children = pageNavChildren(pageLinks);
      items.push(children.length > 0 ? { ...item, children } : { ...item });
      continue;
    }
    items.push({
      ...item,
      children: item.children?.filter((child) => isModuleVisible(child.moduleKey, enabledModules)),
    });
  }

  const managementChildren = MANAGEMENT_CHILDREN.filter(
    (child) => enabledModules.has(child.editorModule) && canManageModule(user, child.editorModule),
  ).map((child) => ({
    id: child.id,
    label: child.label,
    href: child.href,
    moduleKey: child.moduleKey,
  }));

  if (managementChildren.length > 0) {
    items.push({
      id: "management",
      label: "Správa obsahu",
      href: managementChildren[0]?.href ?? "/sprava/aktuality",
      children: managementChildren,
    });
  }

  if (user.role === "ADMIN") {
    items.push(SETTINGS_NAV);
  }

  return items;
}

export function flattenNavItems(items: NavItem[]): NavItem[] {
  const flat: NavItem[] = [];
  for (const item of items) {
    flat.push(item);
    if (item.children) {
      flat.push(...item.children);
    }
  }
  return flat;
}

export function buildSearchNavItems(
  user: AccessUser,
  enabledModuleKeys: readonly ModuleKey[],
  pageLinks: readonly ReaderPageNavLink[] = [],
): Array<{ id: string; label: string; href: string; group: string }> {
  const items = flattenNavItems(buildSidebarNav(user, enabledModuleKeys, pageLinks)).map((item) => ({
    id: item.id,
    label: item.label,
    href: item.href,
    group: "Navigace",
  }));

  items.push({ id: "profile", label: "Profil", href: "/profil", group: "Navigace" });

  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.href}:${item.label}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export function buildBottomBar(enabledModuleKeys: readonly ModuleKey[]): {
  primary: BottomBarItem[];
  more: BottomBarItem[];
} {
  const enabledModules = new Set(enabledModuleKeys);
  const used = new Set<ModuleKey>();
  const primary: BottomBarItem[] = [];

  for (const preferred of BOTTOM_BAR_PREFERRED) {
    if (enabledModules.has(preferred.moduleKey)) {
      primary.push({
        id: preferred.moduleKey,
        label: preferred.label,
        href: preferred.href,
        moduleKey: preferred.moduleKey,
      });
      used.add(preferred.moduleKey);
    }
  }

  const fallbackPool = [
    ...BOTTOM_BAR_PREFERRED,
    ...BOTTOM_BAR_FALLBACK,
    ...MODULE_KEYS.filter((key) => key !== "chatbot").map((moduleKey) => ({
      moduleKey,
      label: MODULE_NAV.find((item) => item.moduleKey === moduleKey)?.label ?? moduleKey,
      href: MODULE_NAV.find((item) => item.moduleKey === moduleKey)?.href ?? "/",
    })),
  ];

  for (const candidate of fallbackPool) {
    if (primary.length >= 3) {
      break;
    }
    if (!enabledModules.has(candidate.moduleKey) || used.has(candidate.moduleKey)) {
      continue;
    }
    primary.push({
      id: candidate.moduleKey,
      label: candidate.label,
      href: candidate.href,
      moduleKey: candidate.moduleKey,
    });
    used.add(candidate.moduleKey);
  }

  const sidebar = MODULE_NAV.filter((item) => isModuleVisible(item.moduleKey, enabledModules));
  const more: BottomBarItem[] = sidebar
    .filter((item) => !item.moduleKey || !used.has(item.moduleKey))
    .map((item) => ({
      id: item.id,
      label: item.label,
      href: item.href,
      moduleKey: item.moduleKey,
    }));

  return { primary, more };
}

export function canAccessSettings(user: AccessUser | null | undefined): boolean {
  return Boolean(user && user.isActive && user.role === "ADMIN");
}

export function canAccessManagement(
  user: AccessUser | null | undefined,
  moduleKey: ModuleKey,
  enabledModules: readonly ModuleKey[],
): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  if (!enabledModules.includes(moduleKey)) {
    return false;
  }
  return canManageModule(user, moduleKey);
}
