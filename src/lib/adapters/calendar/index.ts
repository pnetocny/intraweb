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
export { CalendarLiveConfigError, readGoogleCalendarConfig } from "@/lib/adapters/calendar/google";
export { readIcsCalendarConfig } from "@/lib/adapters/calendar/ics-adapter";
export { assertHttpsUrlShape, assertSafeOutboundHttpsUrl, isBlockedIpAddress } from "@/lib/adapters/ssrf";

export type CalendarMode = "mock" | "ICS" | "GOOGLE_API";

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
  return Number.isFinite(value) && value > 0 ? value : 300;
}

function defaultRange(now = new Date()): { from: Date; to: Date } {
  const from = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const to = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
  return { from, to };
}

export async function loadCalendarEvents(
  user: CalendarUser,
  range = defaultRange(),
): Promise<CalendarResult> {
  const mock = getCalendarMode() === "mock";
  const cacheKey = `intraweb:calendar:${user.id}:${range.from.toISOString()}:${range.to.toISOString()}`;
  try {
    const adapter = getCalendarAdapter();
    let events: CalendarEvent[];
    if (mock) {
      events = await adapter.listEvents(range, user);
    } else {
      const cached = await readCacheJson<CalendarEvent[]>(cacheKey);
      events = cached ?? (await adapter.listEvents(range, user));
      if (!cached) {
        await writeCacheJson(cacheKey, events, cacheTtlSec());
      }
    }
    await recordIntegrationSuccess("calendar", user.id);
    return { data: events, degraded: false, mock, message: null };
  } catch (error) {
    await recordIntegrationError("calendar", sanitizeIntegrationError(error));
    const cached = await readCacheJson<CalendarEvent[]>(cacheKey);
    if (cached) {
      return {
        data: cached,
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
