import { prisma } from "@/lib/db";
import {
  DEFAULT_MANDATORY_COUNTDOWN_SECONDS,
  DEFAULT_MANDATORY_REMINDER_MINUTES,
  parseMandatoryCountdownSeconds,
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

export type MandatoryNewsSettings = {
  mandatoryReminderMinutes: number;
  mandatoryModalCountdownSeconds: number;
};

export async function getMandatoryNewsSettings(): Promise<MandatoryNewsSettings> {
  const row = await prisma.moduleConfig.findUnique({
    where: { moduleKey: "news" },
    select: { settings: true },
  });
  const record = settingsRecord(row?.settings);
  return {
    mandatoryReminderMinutes:
      parseMandatoryReminderMinutes(record.mandatoryReminderMinutes) ?? DEFAULT_MANDATORY_REMINDER_MINUTES,
    mandatoryModalCountdownSeconds:
      parseMandatoryCountdownSeconds(record.mandatoryModalCountdownSeconds) ?? DEFAULT_MANDATORY_COUNTDOWN_SECONDS,
  };
}

export async function getMandatoryReminderMinutes(): Promise<number> {
  const settings = await getMandatoryNewsSettings();
  return settings.mandatoryReminderMinutes;
}

export async function getMandatoryModalCountdownSeconds(): Promise<number> {
  const settings = await getMandatoryNewsSettings();
  return settings.mandatoryModalCountdownSeconds;
}

export async function updateMandatoryNewsSettings(
  user: CurrentUser,
  input: {
    mandatoryReminderMinutes?: unknown;
    mandatoryModalCountdownSeconds?: unknown;
  },
): Promise<
  | { ok: true; settings: MandatoryNewsSettings }
  | { ok: false; code: "FORBIDDEN" | "VALIDATION_ERROR"; field?: string }
> {
  if (user.role !== "ADMIN") {
    return { ok: false, code: "FORBIDDEN" };
  }
  const hasReminder = input.mandatoryReminderMinutes !== undefined;
  const hasCountdown = input.mandatoryModalCountdownSeconds !== undefined;
  if (!hasReminder && !hasCountdown) {
    return { ok: false, code: "VALIDATION_ERROR" };
  }

  let parsedReminder: number | null = null;
  if (hasReminder) {
    parsedReminder = parseMandatoryReminderMinutes(input.mandatoryReminderMinutes);
    if (parsedReminder == null) {
      return { ok: false, code: "VALIDATION_ERROR", field: "mandatoryReminderMinutes" };
    }
  }

  let parsedCountdown: number | null = null;
  if (hasCountdown) {
    parsedCountdown = parseMandatoryCountdownSeconds(input.mandatoryModalCountdownSeconds);
    if (parsedCountdown == null) {
      return { ok: false, code: "VALIDATION_ERROR", field: "mandatoryModalCountdownSeconds" };
    }
  }

  const current = await prisma.moduleConfig.findUnique({
    where: { moduleKey: "news" },
    select: { settings: true },
  });
  const settings = settingsRecord(current?.settings);
  if (parsedReminder !== null) {
    settings.mandatoryReminderMinutes = parsedReminder;
  }
  if (parsedCountdown !== null) {
    settings.mandatoryModalCountdownSeconds = parsedCountdown;
  }
  await prisma.moduleConfig.update({
    where: { moduleKey: "news" },
    data: { settings: settings as Prisma.InputJsonValue, updatedById: user.id },
  });
  return {
    ok: true,
    settings: {
      mandatoryReminderMinutes:
        parseMandatoryReminderMinutes(settings.mandatoryReminderMinutes) ?? DEFAULT_MANDATORY_REMINDER_MINUTES,
      mandatoryModalCountdownSeconds:
        parseMandatoryCountdownSeconds(settings.mandatoryModalCountdownSeconds) ?? DEFAULT_MANDATORY_COUNTDOWN_SECONDS,
    },
  };
}

export async function setMandatoryReminderMinutes(
  user: CurrentUser,
  minutes: unknown,
): Promise<{ ok: true; minutes: number } | { ok: false; code: "FORBIDDEN" | "VALIDATION_ERROR" }> {
  const updated = await updateMandatoryNewsSettings(user, { mandatoryReminderMinutes: minutes });
  if (!updated.ok) {
    return { ok: false, code: updated.code };
  }
  return { ok: true, minutes: updated.settings.mandatoryReminderMinutes };
}
