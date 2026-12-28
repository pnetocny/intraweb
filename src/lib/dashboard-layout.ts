import { prisma } from "@/lib/db";
import {
  DEFAULT_WIDGETS,
  normalizeWidgets,
  parseWidgets,
  type DashboardWidget,
} from "@/lib/dashboard-widgets";
import type { CurrentUser } from "@/lib/current-user";
import type { Prisma } from "@/generated/prisma/client";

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

  const globalLayout = await prisma.dashboardLayout.findFirst({
    where: { scope: "GLOBAL" },
  });
  if (globalLayout) {
    return parseWidgets(globalLayout.widgets);
  }

  return DEFAULT_WIDGETS.map((widget) => ({ ...widget }));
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
