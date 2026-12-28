import { fetchSafeHttps } from "@/lib/adapters/ssrf";
import { parseIcsEvents } from "@/lib/adapters/calendar/ics";
import type { CalendarAdapter } from "@/lib/adapters/calendar/types";
import { CalendarLiveConfigError } from "@/lib/adapters/calendar/google";

const ICS_TIMEOUT_MS = 5000;
const ICS_MAX_BYTES = 1_000_000;

export function readIcsCalendarConfig(): { url: string; timeoutMs: number; maxBytes: number } {
  const url = process.env.CALENDAR_ICS_URL?.trim() ?? "";
  if (!url) {
    throw new CalendarLiveConfigError("CALENDAR_MODE=ICS vyžaduje CALENDAR_ICS_URL.");
  }
  const timeoutFromEnv = Number(process.env.CALENDAR_TIMEOUT_MS ?? ICS_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(timeoutFromEnv) ? Math.min(Math.max(timeoutFromEnv, 1000), ICS_TIMEOUT_MS) : ICS_TIMEOUT_MS;
  const maxFromEnv = Number(process.env.CALENDAR_ICS_MAX_BYTES ?? ICS_MAX_BYTES);
  const maxBytes = Number.isFinite(maxFromEnv) && maxFromEnv > 0 ? Math.min(maxFromEnv, ICS_MAX_BYTES) : ICS_MAX_BYTES;
  return { url, timeoutMs, maxBytes };
}

export const icsCalendarAdapter: CalendarAdapter = {
  async listEvents(range) {
    const config = readIcsCalendarConfig();
    const fetched = await fetchSafeHttps({
      url: config.url,
      timeoutMs: config.timeoutMs,
      maxBytes: config.maxBytes,
      headers: { Accept: "text/calendar, text/plain;q=0.9, */*;q=0.1" },
    });
    return parseIcsEvents(fetched.body, range);
  },
};
