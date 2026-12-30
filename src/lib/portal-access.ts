import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/lib/session-user";
import { isModuleEnabled, listEnabledModules } from "@/lib/modules";
import { canAccessManagement, canAccessSettings, type ManagementAccessKey } from "@/lib/navigation";
import type { CurrentUser } from "@/lib/current-user";
import type { ModuleKey } from "@/lib/module-keys";
import {
  canAccessContentImport,
  canManageCategories,
  canOpenMandatoryReadOverview,
  canViewManagedTags,
} from "@/lib/permissions";
import { canManageGlobalQuickLinks } from "@/lib/quick-link-access";
import { hasAuthoredPublishedMandatoryArticle } from "@/features/admin/read-receipt-report";

export async function requirePortalUser(): Promise<CurrentUser> {
  const user = await getCurrentUserFromCookies();
  if (!user) {
    redirect("/prihlaseni");
  }
  return user;
}

export async function requireEnabledModule(moduleKey: ModuleKey): Promise<void> {
  const enabled = await isModuleEnabled(moduleKey);
  if (!enabled) {
    notFound();
  }
}

export async function requireSettingsAdmin(): Promise<CurrentUser> {
  const user = await requirePortalUser();
  if (!canAccessSettings(user)) {
    notFound();
  }
  return user;
}

export async function requireManagementAccess(moduleKey: ManagementAccessKey): Promise<CurrentUser> {
  const user = await requirePortalUser();
  const enabledModules = await listEnabledModules();
  if (!canAccessManagement(user, moduleKey, enabledModules)) {
    notFound();
  }
  return user;
}

export async function requireCategoryManagement(): Promise<CurrentUser> {
  const user = await requirePortalUser();
  if (!canManageCategories(user)) {
    notFound();
  }
  return user;
}

export async function requireTagManagement(): Promise<CurrentUser> {
  const user = await requirePortalUser();
  if (!canViewManagedTags(user)) {
    notFound();
  }
  return user;
}

export async function requireMandatoryReadManagement(): Promise<CurrentUser> {
  const user = await requirePortalUser();
  const newsEnabled = await isModuleEnabled("news");
  if (!newsEnabled) {
    notFound();
  }
  const authored = user.role === "EDITOR" ? await hasAuthoredPublishedMandatoryArticle(user.id) : false;
  if (!canOpenMandatoryReadOverview(user, authored)) {
    notFound();
  }
  return user;
}

export async function requireQuickLinksManagement(): Promise<CurrentUser> {
  const user = await requirePortalUser();
  const dashboardEnabled = await isModuleEnabled("dashboard");
  if (!dashboardEnabled || !canManageGlobalQuickLinks(user)) {
    notFound();
  }
  return user;
}

export async function requireContentImportAccess(): Promise<CurrentUser> {
  const user = await requirePortalUser();
  const newsEnabled = await isModuleEnabled("news");
  if (!canAccessContentImport(user, newsEnabled)) {
    notFound();
  }
  return user;
}
