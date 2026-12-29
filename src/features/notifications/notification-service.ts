import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";

export async function listNotificationsForUser(user: CurrentUser) {
  const preference = await prisma.user.findUnique({
    where: { id: user.id },
    select: { inAppNotificationsEnabled: true },
  });
  const enabled = preference?.inAppNotificationsEnabled !== false;
  const notifications = await prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 40,
  });
  const unreadCount = enabled ? notifications.filter((item) => item.readAt == null).length : 0;
  return {
    data: notifications,
    unreadCount,
    inAppNotificationsEnabled: enabled,
  };
}

export async function markNotificationRead(user: CurrentUser, id: string) {
  const existing = await prisma.notification.findFirst({
    where: { id, userId: user.id },
  });
  if (!existing) {
    return null;
  }
  if (existing.readAt) {
    return existing;
  }
  return prisma.notification.update({
    where: { id: existing.id },
    data: { readAt: new Date() },
  });
}

export async function markAllNotificationsRead(user: CurrentUser) {
  const result = await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  return result.count;
}

export async function setInAppNotificationsEnabled(user: CurrentUser, enabled: boolean) {
  await prisma.user.update({
    where: { id: user.id },
    data: { inAppNotificationsEnabled: enabled },
  });
  return enabled;
}
