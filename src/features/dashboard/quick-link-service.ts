import { prisma } from "@/lib/db";
import { loadAudienceMap, replaceAudience } from "@/lib/audience";
import { canAccessContent } from "@/lib/permissions";
import { isModuleEnabled } from "@/lib/modules";
import { canCreateQuickLinkScope, canMutateQuickLink } from "@/lib/quick-link-access";
import { parseQuickLinkInput, type QuickLinkInput } from "@/features/dashboard/quick-link-input";
import type { CurrentUser } from "@/lib/current-user";
import type { QuickLinkIconName } from "@/lib/quick-link-icons";

export type QuickLinkView = {
  id: string;
  scope: "GLOBAL" | "USER";
  userId: string | null;
  title: string;
  url: string;
  icon: QuickLinkIconName | string;
  isForced: boolean;
  sortOrder: number;
  hidden: boolean;
  groupIds: string[];
};

async function groupIdsFor(linkIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  for (const id of linkIds) {
    map.set(id, []);
  }
  if (linkIds.length === 0) {
    return map;
  }
  const rows = await prisma.contentAudience.findMany({
    where: { entityType: "QUICK_LINK", entityId: { in: linkIds } },
    select: { entityId: true, groupId: true },
  });
  for (const row of rows) {
    const list = map.get(row.entityId) ?? [];
    list.push(row.groupId);
    map.set(row.entityId, list);
  }
  return map;
}

function toView(
  link: {
    id: string;
    scope: "GLOBAL" | "USER";
    userId: string | null;
    title: string;
    url: string;
    icon: string;
    isForced: boolean;
    sortOrder: number;
  },
  hidden: boolean,
  groupIds: string[],
): QuickLinkView {
  return {
    id: link.id,
    scope: link.scope,
    userId: link.userId,
    title: link.title,
    url: link.url,
    icon: link.icon,
    isForced: link.isForced,
    sortOrder: link.sortOrder,
    hidden,
    groupIds,
  };
}

export async function listQuickLinksForUser(user: CurrentUser): Promise<{
  visible: QuickLinkView[];
  company: QuickLinkView[];
  personal: QuickLinkView[];
}> {
  const dashboardEnabled = await isModuleEnabled("dashboard");
  const [globals, personalRows, dismissals] = await Promise.all([
    prisma.quickLink.findMany({
      where: { scope: "GLOBAL" },
      orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
    }),
    prisma.quickLink.findMany({
      where: { scope: "USER", userId: user.id },
      orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
    }),
    prisma.quickLinkDismissal.findMany({
      where: { userId: user.id },
      select: { quickLinkId: true },
    }),
  ]);
  const dismissed = new Set(dismissals.map((row) => row.quickLinkId));
  const audiences = await loadAudienceMap(
    "QUICK_LINK",
    globals.map((link) => link.id),
  );
  const groupMap = await groupIdsFor(globals.map((link) => link.id));
  const company = globals
    .filter((link) =>
      canAccessContent({
        user,
        targetGroups: audiences.get(link.id) ?? [],
        moduleEnabled: dashboardEnabled,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "dashboard",
      }) === "ALLOW",
    )
    .map((link) => toView(link, !link.isForced && dismissed.has(link.id), groupMap.get(link.id) ?? []));
  const personal = personalRows.map((link) => toView(link, false, []));
  const visible = [...company.filter((link) => !link.hidden), ...personal];
  return { visible, company, personal };
}

export async function listGlobalQuickLinksAdmin(): Promise<QuickLinkView[]> {
  const globals = await prisma.quickLink.findMany({
    where: { scope: "GLOBAL" },
    orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
  });
  const groupMap = await groupIdsFor(globals.map((link) => link.id));
  return globals.map((link) => toView(link, false, groupMap.get(link.id) ?? []));
}

async function assertGroupsExist(groupIds: string[]): Promise<boolean> {
  if (groupIds.length === 0) {
    return true;
  }
  const count = await prisma.groupDefinition.count({
    where: { id: { in: groupIds }, isActive: true },
  });
  return count === groupIds.length;
}

export async function createQuickLink(
  user: CurrentUser,
  body: unknown,
): Promise<
  | { ok: true; link: QuickLinkView }
  | { ok: false; code: "FORBIDDEN" | "VALIDATION_ERROR"; field?: string; issue?: string }
> {
  const record = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const scope = record.scope === "GLOBAL" ? "GLOBAL" : "USER";
  if (!canCreateQuickLinkScope(user, scope)) {
    return { ok: false, code: "FORBIDDEN" };
  }
  const parsed = parseQuickLinkInput(body, { allowForced: scope === "GLOBAL" });
  if (!parsed.ok) {
    return { ok: false, code: "VALIDATION_ERROR", field: parsed.field, issue: parsed.issue };
  }
  if (scope === "GLOBAL" && !(await assertGroupsExist(parsed.value.groupIds))) {
    return { ok: false, code: "VALIDATION_ERROR", field: "groupIds", issue: "invalid" };
  }
  const created = await prisma.quickLink.create({
    data: {
      scope,
      userId: scope === "USER" ? user.id : null,
      title: parsed.value.title,
      url: parsed.value.url,
      icon: parsed.value.icon,
      isForced: scope === "GLOBAL" ? parsed.value.isForced : false,
      sortOrder: parsed.value.sortOrder,
    },
  });
  if (scope === "GLOBAL") {
    await replaceAudience("QUICK_LINK", created.id, parsed.value.groupIds);
  }
  return { ok: true, link: toView(created, false, scope === "GLOBAL" ? parsed.value.groupIds : []) };
}

export async function updateQuickLink(
  user: CurrentUser,
  id: string,
  body: unknown,
): Promise<
  | { ok: true; link: QuickLinkView }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "VALIDATION_ERROR"; field?: string; issue?: string }
> {
  const existing = await prisma.quickLink.findUnique({ where: { id } });
  if (!existing) {
    return { ok: false, code: "NOT_FOUND" };
  }
  if (!canMutateQuickLink(user, existing)) {
    return { ok: false, code: existing.scope === "GLOBAL" ? "FORBIDDEN" : "NOT_FOUND" };
  }
  const parsed = parseQuickLinkInput(body, { allowForced: existing.scope === "GLOBAL" });
  if (!parsed.ok) {
    return { ok: false, code: "VALIDATION_ERROR", field: parsed.field, issue: parsed.issue };
  }
  if (existing.scope === "GLOBAL" && !(await assertGroupsExist(parsed.value.groupIds))) {
    return { ok: false, code: "VALIDATION_ERROR", field: "groupIds", issue: "invalid" };
  }
  const updated = await prisma.quickLink.update({
    where: { id },
    data: {
      title: parsed.value.title,
      url: parsed.value.url,
      icon: parsed.value.icon,
      isForced: existing.scope === "GLOBAL" ? parsed.value.isForced : false,
      sortOrder: parsed.value.sortOrder,
    },
  });
  if (existing.scope === "GLOBAL") {
    await replaceAudience("QUICK_LINK", updated.id, parsed.value.groupIds);
  }
  return {
    ok: true,
    link: toView(updated, false, existing.scope === "GLOBAL" ? parsed.value.groupIds : []),
  };
}

export async function deleteQuickLink(
  user: CurrentUser,
  id: string,
): Promise<{ ok: true; scope: "GLOBAL" | "USER"; title: string } | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" }> {
  const existing = await prisma.quickLink.findUnique({ where: { id } });
  if (!existing) {
    return { ok: false, code: "NOT_FOUND" };
  }
  if (!canMutateQuickLink(user, existing)) {
    return { ok: false, code: existing.scope === "GLOBAL" ? "FORBIDDEN" : "NOT_FOUND" };
  }
  await prisma.contentAudience.deleteMany({ where: { entityType: "QUICK_LINK", entityId: id } });
  await prisma.quickLink.delete({ where: { id } });
  return { ok: true, scope: existing.scope, title: existing.title };
}

export async function setQuickLinkHidden(
  user: CurrentUser,
  id: string,
  hidden: boolean,
): Promise<{ ok: true } | { ok: false; code: "NOT_FOUND" | "VALIDATION_ERROR" }> {
  const existing = await prisma.quickLink.findUnique({ where: { id } });
  if (!existing || existing.scope !== "GLOBAL") {
    return { ok: false, code: "NOT_FOUND" };
  }
  if (existing.isForced) {
    return { ok: false, code: "VALIDATION_ERROR" };
  }
  const audiences = await loadAudienceMap("QUICK_LINK", [existing.id]);
  const dashboardEnabled = await isModuleEnabled("dashboard");
  const allowed =
    canAccessContent({
      user,
      targetGroups: audiences.get(existing.id) ?? [],
      moduleEnabled: dashboardEnabled,
      status: "PUBLISHED",
      view: "reader",
      moduleKey: "dashboard",
    }) === "ALLOW";
  if (!allowed) {
    return { ok: false, code: "NOT_FOUND" };
  }
  if (hidden) {
    await prisma.quickLinkDismissal.upsert({
      where: { userId_quickLinkId: { userId: user.id, quickLinkId: id } },
      update: {},
      create: { userId: user.id, quickLinkId: id },
    });
  } else {
    await prisma.quickLinkDismissal.deleteMany({ where: { userId: user.id, quickLinkId: id } });
  }
  return { ok: true };
}

export type { QuickLinkInput };
