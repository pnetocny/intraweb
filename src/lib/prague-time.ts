export const PRAGUE_TIME_ZONE = "Europe/Prague";

const WINDOWS_TO_IANA_TZ: Record<string, string> = {
  "central europe standard time": "Europe/Prague",
  "central european standard time": "Europe/Warsaw",
  "w. europe standard time": "Europe/Berlin",
  "romance standard time": "Europe/Paris",
  "gmt standard time": "Europe/London",
  "greenwich standard time": "UTC",
  "utc": "UTC",
  "coordinated universal time": "UTC",
  "e. europe standard time": "Europe/Chisinau",
  "fle standard time": "Europe/Helsinki",
  "gtb standard time": "Europe/Athens",
  "eastern standard time": "America/New_York",
  "central standard time": "America/Chicago",
  "mountain standard time": "America/Denver",
  "pacific standard time": "America/Los_Angeles",
  "tokyo standard time": "Asia/Tokyo",
  "china standard time": "Asia/Shanghai",
  "india standard time": "Asia/Kolkata",
  "aus eastern standard time": "Australia/Sydney",
  "singapore standard time": "Asia/Singapore",
  "israel standard time": "Asia/Jerusalem",
  "south africa standard time": "Africa/Johannesburg",
};

const VALID_TIME_ZONES = new Map<string, boolean>();

function isValidIanaTimeZone(candidate: string): boolean {
  const cached = VALID_TIME_ZONES.get(candidate);
  if (cached !== undefined) {
    return cached;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate });
    VALID_TIME_ZONES.set(candidate, true);
    return true;
  } catch {
    VALID_TIME_ZONES.set(candidate, false);
    return false;
  }
}

/**
 * Převede Windows/Exchange TZID (např. "Central Europe Standard Time") nebo libovolný TZID
 * na platnou IANA zónu; pro neznámou zónu bezpečně spadne na Europe/Prague bez RangeError.
 */
export function resolveTimeZone(rawTimeZone: string | null | undefined, fallback = PRAGUE_TIME_ZONE): string {
  if (!rawTimeZone) {
    return fallback;
  }
  const cleaned = rawTimeZone.trim().replace(/^["'/]+|["']+$/g, "");
  if (!cleaned) {
    return fallback;
  }
  const mapped = WINDOWS_TO_IANA_TZ[cleaned.toLowerCase()];
  if (mapped && isValidIanaTimeZone(mapped)) {
    return mapped;
  }
  if (isValidIanaTimeZone(cleaned)) {
    return cleaned;
  }
  return fallback;
}

export function pragueDateParts(value: Date): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
  weekday: string;
} {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: PRAGUE_TIME_ZONE,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);

  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
    weekday: read("weekday"),
  };
}

export function pragueTodayIsoDate(now = new Date()): string {
  const parts = pragueDateParts(now);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function isPragueWeekend(now = new Date()): boolean {
  const weekday = pragueDateParts(now).weekday;
  return weekday === "Sat" || weekday === "Sun";
}

export function formatPragueDate(value: Date): string {
  const parts = pragueDateParts(value);
  return `${parts.day}.${parts.month}.${parts.year}`;
}

export function formatPragueTime(value: Date): string {
  const parts = pragueDateParts(value);
  return `${parts.hour}:${parts.minute}`;
}

export function zonedLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  const safeZone = resolveTimeZone(timeZone, PRAGUE_TIME_ZONE);
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const offset = timeZoneOffsetMs(new Date(utcGuess), safeZone);
  const adjusted = new Date(utcGuess - offset);
  const secondOffset = timeZoneOffsetMs(adjusted, safeZone);
  if (secondOffset !== offset) {
    return new Date(utcGuess - secondOffset);
  }
  return adjusted;
}

function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  const asUtc = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second"));
  return asUtc - date.getTime();
}

export function formatPragueDateTimeMinutes(value: Date): string {
  return `${formatPragueDate(value)} ${formatPragueTime(value)}`;
}

export function formatPragueDateTime(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: PRAGUE_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);

  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${read("day")}.${read("month")}.${read("year")} ${read("hour")}:${read("minute")}:${read("second")}`;
}
