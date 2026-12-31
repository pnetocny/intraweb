export const DEFAULT_MANDATORY_COUNTDOWN_SECONDS = 10;
export const MIN_MANDATORY_COUNTDOWN_SECONDS = 3;
export const MAX_MANDATORY_COUNTDOWN_SECONDS = 20;
export const MANDATORY_SNOOZE_GUARD_MS = DEFAULT_MANDATORY_COUNTDOWN_SECONDS * 1000;
export const DEFAULT_MANDATORY_REMINDER_MINUTES = 60;
export const MANDATORY_SNOOZE_PREFIX = "intraweb-mandatory-snooze";

export function parseMandatoryReminderMinutes(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
  if (!Number.isInteger(numeric) || numeric < 0 || numeric > 1440) {
    return null;
  }
  return numeric;
}

export function parseMandatoryCountdownSeconds(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
  if (
    !Number.isInteger(numeric) ||
    numeric < MIN_MANDATORY_COUNTDOWN_SECONDS ||
    numeric > MAX_MANDATORY_COUNTDOWN_SECONDS
  ) {
    return null;
  }
  return numeric;
}

export function snoozeStorageKey(userId: string, articleId: string, articleVersion: number): string {
  return `${MANDATORY_SNOOZE_PREFIX}:${userId}:${articleId}:${articleVersion}`;
}

export function pragueDateKey(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Prague",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

export function isMandatorySnoozeActive(input: {
  snoozedAt: number | null;
  now: number;
  reminderMinutes: number;
}): boolean {
  if (input.snoozedAt == null || !Number.isFinite(input.snoozedAt)) {
    return false;
  }
  if (input.reminderMinutes === 0) {
    return pragueDateKey(input.snoozedAt) === pragueDateKey(input.now);
  }
  return input.now - input.snoozedAt < input.reminderMinutes * 60_000;
}

export function shouldOpenMandatoryModal(input: {
  snoozedAt: number | null;
  now: number;
  reminderMinutes: number;
  forceOpen: boolean;
}): boolean {
  if (input.forceOpen) {
    return true;
  }
  return !isMandatorySnoozeActive(input);
}

export function canSnoozeMandatoryModal(
  elapsedMs: number,
  guardSeconds = DEFAULT_MANDATORY_COUNTDOWN_SECONDS,
): boolean {
  return elapsedMs >= guardSeconds * 1000;
}

export function snoozeWritesReadReceipt(): false {
  return false;
}

export function remainingSnoozeGuardSeconds(
  elapsedMs: number,
  guardSeconds = DEFAULT_MANDATORY_COUNTDOWN_SECONDS,
): number {
  const remaining = Math.ceil((guardSeconds * 1000 - elapsedMs) / 1000);
  return remaining > 0 ? remaining : 0;
}
