import { createSign } from "node:crypto";
import { PRAGUE_TIME_ZONE, zonedLocalToUtc } from "@/lib/prague-time";
import type { CalendarAdapter, CalendarEvent } from "@/lib/adapters/calendar/types";

const DEFAULT_GOOGLE_TIMEOUT_MS = 5000;
const MAX_GOOGLE_TIMEOUT_MS = 15000;
const MAX_GOOGLE_PAGES = 10;
const TOKEN_REFRESH_BUFFER_MS = 60_000;

type CachedToken = {
  cacheKey: string;
  accessToken: string;
  expiresAtMs: number;
};

let cachedToken: CachedToken | null = null;

export function clearGoogleTokenCache(): void {
  cachedToken = null;
}

export class CalendarLiveConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CalendarLiveConfigError";
  }
}

export function readGoogleCalendarConfig(): {
  calendarId: string;
  clientEmail: string;
  privateKey: string;
  timeoutMs: number;
} {
  const calendarId = process.env.CALENDAR_GOOGLE_CALENDAR_ID?.trim() ?? "";
  const clientEmail = process.env.CALENDAR_GOOGLE_CLIENT_EMAIL?.trim() ?? "";
  const privateKey = (process.env.CALENDAR_GOOGLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim();
  if (!calendarId || !clientEmail || !privateKey) {
    throw new CalendarLiveConfigError(
      "CALENDAR_MODE=GOOGLE_API vyžaduje CALENDAR_GOOGLE_CALENDAR_ID, CALENDAR_GOOGLE_CLIENT_EMAIL a CALENDAR_GOOGLE_PRIVATE_KEY.",
    );
  }
  const timeoutFromEnv = Number(process.env.CALENDAR_TIMEOUT_MS ?? DEFAULT_GOOGLE_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(timeoutFromEnv)
    ? Math.min(Math.max(Math.floor(timeoutFromEnv), 1000), MAX_GOOGLE_TIMEOUT_MS)
    : DEFAULT_GOOGLE_TIMEOUT_MS;
  return { calendarId, clientEmail, privateKey, timeoutMs };
}

function base64Url(value: Buffer | string): string {
  const buffer = typeof value === "string" ? Buffer.from(value) : value;
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function googleAccessToken(config: {
  clientEmail: string;
  privateKey: string;
  timeoutMs: number;
}): Promise<string> {
  const cacheKey = `${config.clientEmail}:${config.privateKey.slice(0, 32)}`;
  if (cachedToken && cachedToken.cacheKey === cacheKey && Date.now() < cachedToken.expiresAtMs) {
    return cachedToken.accessToken;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64Url(
    JSON.stringify({
      iss: config.clientEmail,
      scope: "https://www.googleapis.com/auth/calendar.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const signature = base64Url(signer.sign(config.privateKey));
  const assertion = `${header}.${claim}.${signature}`;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(config.timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`Google token endpoint vrátil HTTP ${response.status}.`);
  }
  const payload = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!payload.access_token) {
    throw new Error("Google token endpoint nevrátil access_token.");
  }
  const expiresInSec =
    typeof payload.expires_in === "number" && Number.isFinite(payload.expires_in) && payload.expires_in > 120
      ? payload.expires_in
      : 3600;
  cachedToken = {
    cacheKey,
    accessToken: payload.access_token,
    expiresAtMs: Date.now() + expiresInSec * 1000 - TOKEN_REFRESH_BUFFER_MS,
  };
  return payload.access_token;
}

function parsePragueAllDayDate(dateStr: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return zonedLocalToUtc(year, month, day, 0, 0, 0, PRAGUE_TIME_ZONE).toISOString();
}

export function mapGoogleEvent(item: Record<string, unknown>): CalendarEvent | null {
  const id = typeof item.id === "string" ? item.id : null;
  if (!id) {
    return null;
  }
  if (typeof item.status === "string" && item.status.toLowerCase() === "cancelled") {
    return null;
  }
  const start = item.start && typeof item.start === "object" ? (item.start as Record<string, unknown>) : {};
  const end = item.end && typeof item.end === "object" ? (item.end as Record<string, unknown>) : {};
  const startDateTime = typeof start.dateTime === "string" ? start.dateTime : null;
  const startDate = typeof start.date === "string" ? start.date : null;
  const endDateTime = typeof end.dateTime === "string" ? end.dateTime : null;
  const endDate = typeof end.date === "string" ? end.date : null;

  const startsAt = startDateTime
    ? new Date(startDateTime).toISOString()
    : startDate
      ? parsePragueAllDayDate(startDate)
      : null;
  const endsAt = endDateTime
    ? new Date(endDateTime).toISOString()
    : endDate
      ? parsePragueAllDayDate(endDate)
      : startsAt;
  if (!startsAt || !endsAt) {
    return null;
  }
  return {
    id,
    title: typeof item.summary === "string" && item.summary.trim() ? item.summary : "Událost bez názvu",
    startsAt,
    endsAt,
    allDay: Boolean(startDate && !startDateTime),
    location: typeof item.location === "string" ? item.location : null,
    source: "google",
  };
}

export const googleCalendarAdapter: CalendarAdapter = {
  async listEvents(range) {
    const config = readGoogleCalendarConfig();
    const token = await googleAccessToken(config);
    const allEvents: CalendarEvent[] = [];
    let pageToken: string | null = null;

    for (let page = 0; page < MAX_GOOGLE_PAGES; page += 1) {
      const url = new URL(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(config.calendarId)}/events`,
      );
      url.searchParams.set("singleEvents", "true");
      url.searchParams.set("orderBy", "startTime");
      url.searchParams.set("maxResults", "250");
      url.searchParams.set("timeMin", range.from.toISOString());
      url.searchParams.set("timeMax", range.to.toISOString());
      url.searchParams.set("timeZone", PRAGUE_TIME_ZONE);
      if (pageToken) {
        url.searchParams.set("pageToken", pageToken);
      }

      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(config.timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`Google Calendar vrátil HTTP ${response.status}.`);
      }
      const payload = (await response.json()) as { items?: unknown; nextPageToken?: unknown };
      if (Array.isArray(payload.items)) {
        for (const item of payload.items) {
          if (item && typeof item === "object") {
            const mapped = mapGoogleEvent(item as Record<string, unknown>);
            if (mapped) {
              allEvents.push(mapped);
            }
          }
        }
      }
      if (typeof payload.nextPageToken === "string" && payload.nextPageToken.trim()) {
        pageToken = payload.nextPageToken.trim();
      } else {
        break;
      }
    }

    return allEvents;
  },
};
