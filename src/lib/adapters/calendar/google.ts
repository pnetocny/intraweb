import { createSign } from "node:crypto";
import type { CalendarAdapter, CalendarEvent } from "@/lib/adapters/calendar/types";

const GOOGLE_TIMEOUT_MS = 5000;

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
} {
  const calendarId = process.env.CALENDAR_GOOGLE_CALENDAR_ID?.trim() ?? "";
  const clientEmail = process.env.CALENDAR_GOOGLE_CLIENT_EMAIL?.trim() ?? "";
  const privateKey = (process.env.CALENDAR_GOOGLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim();
  if (!calendarId || !clientEmail || !privateKey) {
    throw new CalendarLiveConfigError(
      "CALENDAR_MODE=GOOGLE_API vyžaduje CALENDAR_GOOGLE_CALENDAR_ID, CALENDAR_GOOGLE_CLIENT_EMAIL a CALENDAR_GOOGLE_PRIVATE_KEY.",
    );
  }
  return { calendarId, clientEmail, privateKey };
}

function base64Url(value: Buffer | string): string {
  const buffer = typeof value === "string" ? Buffer.from(value) : value;
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function googleAccessToken(): Promise<string> {
  const config = readGoogleCalendarConfig();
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
    signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Google token endpoint vrátil HTTP ${response.status}.`);
  }
  const payload = (await response.json()) as { access_token?: string };
  if (!payload.access_token) {
    throw new Error("Google token endpoint nevrátil access_token.");
  }
  return payload.access_token;
}

function mapGoogleEvent(item: Record<string, unknown>): CalendarEvent | null {
  const id = typeof item.id === "string" ? item.id : null;
  if (!id) {
    return null;
  }
  const start = item.start && typeof item.start === "object" ? (item.start as Record<string, unknown>) : {};
  const end = item.end && typeof item.end === "object" ? (item.end as Record<string, unknown>) : {};
  const startDateTime = typeof start.dateTime === "string" ? start.dateTime : null;
  const startDate = typeof start.date === "string" ? start.date : null;
  const endDateTime = typeof end.dateTime === "string" ? end.dateTime : null;
  const endDate = typeof end.date === "string" ? end.date : null;
  const startsAt = startDateTime ?? (startDate ? `${startDate}T00:00:00.000Z` : null);
  const endsAt = endDateTime ?? (endDate ? `${endDate}T00:00:00.000Z` : startsAt);
  if (!startsAt || !endsAt) {
    return null;
  }
  return {
    id,
    title: typeof item.summary === "string" && item.summary.trim() ? item.summary : "Událost bez názvu",
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(endsAt).toISOString(),
    allDay: Boolean(startDate && !startDateTime),
    location: typeof item.location === "string" ? item.location : null,
    source: "google",
  };
}

export const googleCalendarAdapter: CalendarAdapter = {
  async listEvents(range) {
    const config = readGoogleCalendarConfig();
    const token = await googleAccessToken();
    const url = new URL(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(config.calendarId)}/events`,
    );
    url.searchParams.set("singleEvents", "true");
    url.searchParams.set("orderBy", "startTime");
    url.searchParams.set("timeMin", range.from.toISOString());
    url.searchParams.set("timeMax", range.to.toISOString());
    url.searchParams.set("timeZone", "Europe/Prague");

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Google Calendar vrátil HTTP ${response.status}.`);
    }
    const payload = (await response.json()) as { items?: unknown };
    if (!Array.isArray(payload.items)) {
      return [];
    }
    return payload.items
      .map((item) => (item && typeof item === "object" ? mapGoogleEvent(item as Record<string, unknown>) : null))
      .filter((item): item is CalendarEvent => item !== null);
  },
};
