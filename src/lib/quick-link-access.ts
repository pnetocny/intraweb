import type { AccessUser } from "@/lib/permissions";

export type QuickLinkMutationTarget = {
  scope: "GLOBAL" | "USER";
  userId: string | null;
};

export function canManageGlobalQuickLinks(user: AccessUser | null | undefined): boolean {
  return Boolean(user && user.isActive === true && (user.role === "ADMIN" || user.role === "EDITOR"));
}

export function canMutateQuickLink(user: AccessUser, link: QuickLinkMutationTarget): boolean {
  if (!user.isActive) {
    return false;
  }
  if (link.scope === "GLOBAL") {
    return canManageGlobalQuickLinks(user);
  }
  return link.scope === "USER" && link.userId === user.id;
}

export function canCreateQuickLinkScope(user: AccessUser, scope: "GLOBAL" | "USER"): boolean {
  if (!user.isActive) {
    return false;
  }
  if (scope === "GLOBAL") {
    return canManageGlobalQuickLinks(user);
  }
  return scope === "USER";
}
