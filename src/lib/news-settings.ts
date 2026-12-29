import { prisma } from "@/lib/db";
import {
  DEFAULT_MANDATORY_REMINDER_MINUTES,
  parseMandatoryReminderMinutes,
} from "@/lib/mandatory-snooze";
import type { CurrentUser } from "@/lib/current-user";
import type { Prisma } from "@/generated/prisma/client";

function settingsRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>) };
  }
  return {};
}

export async function getMandatoryReminderMinutes(): Promise<number> {
  const row = await prisma.moduleConfig.findUnique({
    where: { moduleKey: "news" },
    select: { settings: true },
  });
  const parsed = parseMandatoryReminderMinutes(settingsRecord(row?.settings).mandatoryReminderMinutes);
  return parsed ?? DEFAULT_MANDATORY_REMINDER_MINUTES;
}

export async function setMandatoryReminderMinutes(
  user: CurrentUser,
  minutes: unknown,
): Promise<{ ok: true; minutes: number } | { ok: false; code: "FORBIDDEN" | "VALIDATION_ERROR" }> {
  if (user.role !== "ADMIN") {
    return { ok: false, code: "FORBIDDEN" };
  }
  const parsed = parseMandatoryReminderMinutes(minutes);
  if (parsed == null) {
    return { ok: false, code: "VALIDATION_ERROR" };
  }
  const current = await prisma.moduleConfig.findUnique({
    where: { moduleKey: "news" },
    select: { settings: true },
  });
  const settings = settingsRecord(current?.settings);
  settings.mandatoryReminderMinutes = parsed;
  await prisma.moduleConfig.update({
    where: { moduleKey: "news" },
    data: { settings: settings as Prisma.InputJsonValue, updatedById: user.id },
  });
  return { ok: true, minutes: parsed };
}
