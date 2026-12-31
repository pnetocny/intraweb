import { readCacheJson, writeCacheJson } from "@/lib/adapters/cache";
import { sanitizeIntegrationError } from "@/lib/adapters/sanitize";
import { recordIntegrationError, recordIntegrationSuccess } from "@/lib/adapters/sync-state";
import { googleCalendarAdapter, readGoogleCalendarConfig } from "@/lib/adapters/calendar/google";
import { icsCalendarAdapter, readIcsCalendarConfig } from "@/lib/adapters/calendar/ics-adapter";
import { mockCalendarAdapter } from "@/lib/adapters/calendar/mock";
import type { CalendarAdapter, CalendarEvent, CalendarResult, CalendarUser } from "@/lib/adapters/calendar/types";

export type { CalendarAdapter, CalendarEvent, CalendarResult, CalendarUser } from "@/lib/adapters/calendar/types";
export { parseIcsEvents } from "@/lib/adapters/calendar/ics";
export { mockCalendarAdapter, buildMockCalendarEvents } from "@/lib/adapters/calendar/mock";
export {
  CalendarLiveConfigError,
  clearGoogleTokenCache,
  readGoogleCalendarConfig,
} from "@/lib/adapters/calendar/google";
export { readIcsCalendarConfig } from "@/lib/adapters/calendar/ics-adapter";
export { assertHttpsUrlShape, assertSafeOutboundHttpsUrl, isBlockedIpAddress } from "@/lib/adapters/ssrf";

export type CalendarMode = "mock" | "ICS" | "GOOGLE_API";

const CACHE_BUCKET_MS = 15 * 60 * 1000;

export function getCalendarMode(): CalendarMode {
  const raw = (process.env.CALENDAR_MODE ?? "mock").trim();
  const normalized = raw.toUpperCase();
  if (normalized === "MOCK") {
    return "mock";
  }
  if (normalized === "ICS") {
    return "ICS";
  }
  if (normalized === "GOOGLE_API" || normalized === "GOOGLE") {
    return "GOOGLE_API";
  }
  throw new Error("CALENDAR_MODE musí být mock, ICS nebo GOOGLE_API.");
}

export function getCalendarAdapter(): CalendarAdapter {
  const mode = getCalendarMode();
  if (mode === "ICS") {
    readIcsCalendarConfig();
    return icsCalendarAdapter;
  }
  if (mode === "GOOGLE_API") {
    readGoogleCalendarConfig();
    return googleCalendarAdapter;
  }
  return mockCalendarAdapter;
}

function cacheTtlSec(): number {
  const value = Number(process.env.CALENDAR_CACHE_TTL_SEC ?? 300);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 300;
}

function staleCacheTtlSec(): number {
  const value = Number(process.env.CALENDAR_STALE_TTL_SEC ?? 86400);
  const fallback = Math.max(cacheTtlSec() * 12, 3600);
  return Number.isFinite(value) && value > cacheTtlSec() ? Math.floor(value) : fallback;
}

export function defaultCalendarRange(now = new Date()): { from: Date; to: Date } {
  const from = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1, 0, 0, 0, 0),
  );
  const to = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 60, 23, 59, 59, 0),
  );
  return { from, to };
}

function roundToBucketIso(date: Date): string {
  const bucketed = Math.floor(date.getTime() / CACHE_BUCKET_MS) * CACHE_BUCKET_MS;
  return new Date(bucketed).toISOString();
}

export function buildCalendarCacheKeys(
  mode: CalendarMode,
  range: { from: Date; to: Date },
): { freshKey: string; staleKey: string } {
  const windowKey = `${mode}:${roundToBucketIso(range.from)}:${roundToBucketIso(range.to)}`;
  return {
    freshKey: `intraweb:calendar:fresh:${windowKey}`,
    staleKey: `intraweb:calendar:stale:${windowKey}`,
  };
}

export async function loadCalendarEvents(
  user: CalendarUser,
  range = defaultCalendarRange(),
): Promise<CalendarResult> {
  const mode = getCalendarMode();
  const mock = mode === "mock";
  const { freshKey, staleKey } = buildCalendarCacheKeys(mode, range);
  try {
    const adapter = getCalendarAdapter();
    let events: CalendarEvent[];
    if (mock) {
      events = await adapter.listEvents(range, user);
    } else {
      const cached = await readCacheJson<CalendarEvent[]>(freshKey);
      if (cached) {
        events = cached;
      } else {
        events = await adapter.listEvents(range, user);
        await Promise.all([
          writeCacheJson(freshKey, events, cacheTtlSec()),
          writeCacheJson(staleKey, events, staleCacheTtlSec()),
        ]);
      }
    }
    await recordIntegrationSuccess("calendar", user.id);
    return { data: events, degraded: false, mock, message: null };
  } catch (error) {
    await recordIntegrationError("calendar", sanitizeIntegrationError(error));
    const stale = await readCacheJson<CalendarEvent[]>(staleKey);
    if (stale) {
      return {
        data: stale,
        degraded: true,
        mock,
        message: "Kalendář je nedostupný, zobrazují se poslední uložené události.",
      };
    }
    return {
      data: [],
      degraded: true,
      mock,
      message: sanitizeIntegrationError(error),
    };
  }
}

export function upcomingEvents(events: CalendarEvent[], limit = 5, now = new Date()): CalendarEvent[] {
  return events
    .filter((event) => new Date(event.endsAt) >= now)
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt))
    .slice(0, limit);
}
