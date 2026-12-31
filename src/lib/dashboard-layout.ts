import { prisma } from "@/lib/db";
import {
  DEFAULT_WIDGETS,
  normalizeWidgets,
  parseWidgets,
  type DashboardWidget,
} from "@/lib/dashboard-widgets";
import type { CurrentUser } from "@/lib/current-user";
import type { Prisma } from "@/generated/prisma/client";

export async function getGlobalDashboardLayout(): Promise<DashboardWidget[]> {
  const globalLayout = await prisma.dashboardLayout.findFirst({
    where: { scope: "GLOBAL", userId: null },
  });
  if (globalLayout) {
    return parseWidgets(globalLayout.widgets);
  }
  return DEFAULT_WIDGETS.map((widget) => ({ ...widget }));
}

export async function hasUserCustomDashboardLayout(userId: string): Promise<boolean> {
  const existing = await prisma.dashboardLayout.findFirst({
    where: { scope: "USER", userId },
    select: { id: true },
  });
  return Boolean(existing);
}

export async function resolveDashboardLayout(user: CurrentUser): Promise<DashboardWidget[]> {
  const userLayout = await prisma.dashboardLayout.findFirst({
    where: { scope: "USER", userId: user.id },
  });
  if (userLayout) {
    return parseWidgets(userLayout.widgets);
  }

  const roleLayout = await prisma.dashboardLayout.findFirst({
    where: { scope: "ROLE", role: user.role },
  });
  if (roleLayout) {
    return parseWidgets(roleLayout.widgets);
  }

  return getGlobalDashboardLayout();
}

export async function saveUserDashboardLayout(user: CurrentUser, widgets: DashboardWidget[]): Promise<DashboardWidget[]> {
  const normalized = normalizeWidgets(widgets);
  const existing = await prisma.dashboardLayout.findFirst({
    where: { scope: "USER", userId: user.id },
  });
  if (existing) {
    await prisma.dashboardLayout.update({
      where: { id: existing.id },
      data: { widgets: normalized as unknown as Prisma.InputJsonValue },
    });
  } else {
    await prisma.dashboardLayout.create({
      data: {
        scope: "USER",
        userId: user.id,
        widgets: normalized as unknown as Prisma.InputJsonValue,
      },
    });
  }
  return normalized;
}

export async function resetUserDashboardLayout(user: CurrentUser): Promise<DashboardWidget[]> {
  await prisma.dashboardLayout.deleteMany({
    where: { scope: "USER", userId: user.id },
  });
  return resolveDashboardLayout(user);
}

export async function saveGlobalDashboardLayout(
  user: CurrentUser,
  widgets: DashboardWidget[],
): Promise<{ ok: true; widgets: DashboardWidget[] } | { ok: false; code: "FORBIDDEN" }> {
  if (user.role !== "ADMIN") {
    return { ok: false, code: "FORBIDDEN" };
  }
  const normalized = normalizeWidgets(widgets);
  const existing = await prisma.dashboardLayout.findFirst({
    where: { scope: "GLOBAL", userId: null },
  });
  if (existing) {
    await prisma.dashboardLayout.update({
      where: { id: existing.id },
      data: { widgets: normalized as unknown as Prisma.InputJsonValue },
    });
  } else {
    await prisma.dashboardLayout.create({
      data: {
        scope: "GLOBAL",
        userId: null,
        role: null,
        widgets: normalized as unknown as Prisma.InputJsonValue,
      },
    });
  }
  return { ok: true, widgets: normalized };
}
