import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/lib/session-user";
import { isModuleEnabled, listEnabledModules } from "@/lib/modules";
import { canAccessManagement, canAccessSettings } from "@/lib/navigation";
import type { CurrentUser } from "@/lib/current-user";
import type { ModuleKey } from "@/lib/module-keys";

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

export async function requireManagementAccess(moduleKey: ModuleKey): Promise<CurrentUser> {
  const user = await requirePortalUser();
  const enabledModules = await listEnabledModules();
  if (!canAccessManagement(user, moduleKey, enabledModules)) {
    notFound();
  }
  return user;
}
