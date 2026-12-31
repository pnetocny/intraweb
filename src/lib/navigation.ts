import {
  canAccessContentImport,
  canManageCategories,
  canOpenMandatoryReadOverview,
  canViewManagedTags,
  hasEditorPermission,
  type AccessUser,
} from "@/lib/permissions";
import { canManageGlobalQuickLinks } from "@/lib/quick-link-access";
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
  parentId?: string | null;
  sortOrder?: number;
  isHub?: boolean;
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
      { id: "documents-forms", label: "Formuláře", href: "/formulare", moduleKey: "documents" },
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
  { id: "help", label: "Nápověda", href: "/napoveda" },
];

export type NavAccessOptions = {
  authoredMandatoryRead?: boolean;
};

type ManagementChild = NavItem & {
  visible: (
    user: AccessUser,
    enabledModules: ReadonlySet<ModuleKey>,
    options: NavAccessOptions,
  ) => boolean;
};

function canManageEditorModule(user: AccessUser, moduleKey: string): boolean {
  if (user.role === "ADMIN") {
    return true;
  }
  return hasEditorPermission(user, moduleKey, "canView") || hasEditorPermission(user, moduleKey, "canManage");
}

const MANAGEMENT_CHILDREN: ManagementChild[] = [
  {
    id: "manage-news",
    label: "Aktuality",
    href: "/sprava/aktuality",
    moduleKey: "news",
    visible: (user, enabled) => enabled.has("news") && canManageEditorModule(user, "news"),
  },
  {
    id: "manage-polls",
    label: "Ankety",
    href: "/sprava/ankety",
    moduleKey: "news",
    visible: (user, enabled) => enabled.has("news") && canManageEditorModule(user, "news"),
  },
  {
    id: "manage-pages",
    label: "Stránky",
    href: "/sprava/stranky",
    visible: (user) => canManageEditorModule(user, "pages"),
  },
  {
    id: "manage-documents",
    label: "Dokumenty",
    href: "/sprava/dokumenty",
    moduleKey: "documents",
    visible: (user, enabled) => enabled.has("documents") && canManageEditorModule(user, "documents"),
  },
  {
    id: "manage-forms",
    label: "Formuláře",
    href: "/sprava/formulare",
    moduleKey: "documents",
    visible: (user, enabled) => enabled.has("documents") && canManageEditorModule(user, "forms"),
  },
  {
    id: "manage-import",
    label: "Import obsahu",
    href: "/sprava/import",
    visible: (user, enabled) => canAccessContentImport(user, enabled.has("news")),
  },
  {
    id: "manage-quick-links",
    label: "Rychlé odkazy",
    href: "/sprava/rychle-odkazy",
    moduleKey: "dashboard",
    visible: (user, enabled) => enabled.has("dashboard") && canManageGlobalQuickLinks(user),
  },
  {
    id: "manage-mandatory",
    label: "Povinné čtení",
    href: "/sprava/povinne-cteni",
    moduleKey: "news",
    visible: (user, enabled, options) =>
      enabled.has("news") && canOpenMandatoryReadOverview(user, options.authoredMandatoryRead === true),
  },
  {
    id: "manage-people",
    label: "Lidé",
    href: "/sprava/lide",
    moduleKey: "people",
    visible: (user, enabled) => enabled.has("people") && canManageEditorModule(user, "people"),
  },
  {
    id: "manage-merch",
    label: "Merch",
    href: "/sprava/merch",
    moduleKey: "merch",
    visible: (user, enabled) => enabled.has("merch") && canManageEditorModule(user, "merch"),
  },
  {
    id: "manage-attendance",
    label: "Docházka",
    href: "/sprava/dochazka",
    moduleKey: "attendance",
    visible: (user, enabled) => enabled.has("attendance") && canManageEditorModule(user, "attendance"),
  },
  {
    id: "manage-calendar",
    label: "Kalendář",
    href: "/sprava/kalendar",
    moduleKey: "calendar",
    visible: (user, enabled) => enabled.has("calendar") && canManageEditorModule(user, "calendar"),
  },
  {
    id: "manage-categories",
    label: "Kategorie",
    href: "/sprava/kategorie",
    visible: (user) => canManageCategories(user),
  },
  {
    id: "manage-tags",
    label: "Štítky",
    href: "/sprava/stitky",
    visible: (user) => canViewManagedTags(user),
  },
];

const SETTINGS_NAV: NavItem = {
  id: "settings",
  label: "Nastavení aplikace",
  href: "/nastaveni/moduly",
  children: [
    { id: "settings-modules", label: "Moduly", href: "/nastaveni/moduly" },
    { id: "settings-home", label: "Domovská stránka", href: "/nastaveni/domov" },
    { id: "settings-users", label: "Uživatelé a skupiny", href: "/nastaveni/uzivatele" },
    { id: "settings-permissions", label: "Oprávnění editorů", href: "/nastaveni/opravneni" },
    { id: "settings-appearance", label: "Vzhled", href: "/nastaveni/vzhled" },
    { id: "settings-integrations", label: "Integrace", href: "/nastaveni/integrace" },
    { id: "settings-audit", label: "Audit a logy", href: "/nastaveni/audit" },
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
  return canManageEditorModule(user, moduleKey);
}

function compareReaderPages(left: ReaderPageNavLink, right: ReaderPageNavLink): number {
  const leftOrder = left.sortOrder ?? 0;
  const rightOrder = right.sortOrder ?? 0;
  if (leftOrder !== rightOrder) {
    return leftOrder - rightOrder;
  }
  return left.title.localeCompare(right.title, "cs");
}

export function pageNavChildren(pages: readonly ReaderPageNavLink[]): NavItem[] {
  const accessibleIds = new Set(pages.map((page) => page.id));
  const childrenByParent = new Map<string | null, ReaderPageNavLink[]>();
  for (const page of pages) {
    const parentKey = page.parentId && accessibleIds.has(page.parentId) ? page.parentId : null;
    const list = childrenByParent.get(parentKey) ?? [];
    list.push(page);
    childrenByParent.set(parentKey, list);
  }

  const attach = (parentId: string | null): NavItem[] => {
    const siblings = [...(childrenByParent.get(parentId) ?? [])].sort(compareReaderPages);
    return siblings.map((page) => {
      const children = attach(page.id);
      return {
        id: `page-${page.id}`,
        label: page.title,
        title: page.title,
        href: `/stranky/${page.slug}`,
        children: children.length > 0 ? children : undefined,
      };
    });
  };

  return attach(null);
}

export function buildSidebarNav(
  user: AccessUser,
  enabledModuleKeys: readonly ModuleKey[],
  pageLinks: readonly ReaderPageNavLink[] = [],
  options: NavAccessOptions = {},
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

  const managementChildren = MANAGEMENT_CHILDREN.filter((child) =>
    child.visible(user, enabledModules, options),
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
      flat.push(...flattenNavItems(item.children));
    }
  }
  return flat;
}

export function buildSearchNavItems(
  user: AccessUser,
  enabledModuleKeys: readonly ModuleKey[],
  pageLinks: readonly ReaderPageNavLink[] = [],
  options: NavAccessOptions = {},
): Array<{ id: string; label: string; href: string; group: string }> {
  const items = flattenNavItems(buildSidebarNav(user, enabledModuleKeys, pageLinks, options)).map((item) => ({
    id: item.id,
    label: item.label,
    href: item.href,
    group: "Navigace",
  }));

  items.push({ id: "profile", label: "Profil", href: "/profil", group: "Navigace" });
  items.push({ id: "account-settings", label: "Nastavení", href: "/nastaveni-uctu", group: "Navigace" });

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

export type ManagementAccessKey = ModuleKey | "pages" | "forms";

export function canAccessManagement(
  user: AccessUser | null | undefined,
  moduleKey: ManagementAccessKey,
  enabledModules: readonly ModuleKey[],
): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  if (moduleKey === "pages") {
    return canManageEditorModule(user, "pages");
  }
  if (moduleKey === "forms") {
    return enabledModules.includes("documents") && canManageEditorModule(user, "forms");
  }
  if (!enabledModules.includes(moduleKey)) {
    return false;
  }
  return canManageModule(user, moduleKey);
}
