import type { AccessUser } from "@/lib/permissions";

export type QuickLinkMutationTarget = {
  scope: "GLOBAL" | "USER";
  userId: string | null;
};

export function canMutateQuickLink(user: AccessUser, link: QuickLinkMutationTarget): boolean {
  if (!user.isActive) {
    return false;
  }
  if (link.scope === "GLOBAL") {
    return user.role === "ADMIN";
  }
  return link.scope === "USER" && link.userId === user.id;
}

export function canCreateQuickLinkScope(user: AccessUser, scope: "GLOBAL" | "USER"): boolean {
  if (!user.isActive) {
    return false;
  }
  if (scope === "GLOBAL") {
    return user.role === "ADMIN";
  }
  return scope === "USER";
}
