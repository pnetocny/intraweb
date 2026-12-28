import { PRAGUE_TIME_ZONE, zonedLocalToUtc } from "@/lib/prague-time";
import type { CalendarEvent } from "@/lib/adapters/calendar/types";

type IcsDate = {
  iso: string;
  allDay: boolean;
};

function unfoldIcs(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines: string[] = [];
  for (const line of normalized.split("\n")) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1);
    } else {
      lines.push(line);
    }
  }
  return lines;
}

function parseIcsDate(value: string, params: string): IcsDate | null {
  const tzMatch = /(?:^|;)TZID=([^;:]+)/i.exec(params);
  const tzid = tzMatch?.[1]?.replace(/^"|"$/g, "") ?? null;
  const isDateOnly = /(?:^|;)VALUE=DATE(?:;|$)/i.test(params) || /^\d{8}$/.test(value);

  if (isDateOnly) {
    const year = Number(value.slice(0, 4));
    const month = Number(value.slice(4, 6));
    const day = Number(value.slice(6, 8));
    if (!year || !month || !day) {
      return null;
    }
    const start = zonedLocalToUtc(year, month, day, 0, 0, 0, PRAGUE_TIME_ZONE);
    return { iso: start.toISOString(), allDay: true };
  }

  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (match[7] === "Z") {
    return { iso: new Date(Date.UTC(year, month - 1, day, hour, minute, second)).toISOString(), allDay: false };
  }
  const zone = tzid && tzid.length > 0 ? tzid : PRAGUE_TIME_ZONE;
  return { iso: zonedLocalToUtc(year, month, day, hour, minute, second, zone).toISOString(), allDay: false };
}

function unescapeIcs(value: string): string {
  return value.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

export function parseIcsEvents(raw: string, range: { from: Date; to: Date }): CalendarEvent[] {
  const lines = unfoldIcs(raw);
  const events: CalendarEvent[] = [];
  let current: Record<string, { params: string; value: string }> | null = null;

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current) {
        const startRaw = current.DTSTART;
        const endRaw = current.DTEND;
        if (startRaw) {
          const start = parseIcsDate(startRaw.value, startRaw.params);
          const end = endRaw ? parseIcsDate(endRaw.value, endRaw.params) : start;
          if (start && end) {
            const startsAt = new Date(start.iso);
            const endsAt = new Date(end.iso);
            if (endsAt >= range.from && startsAt <= range.to) {
              events.push({
                id: current.UID?.value || `${start.iso}-${current.SUMMARY?.value ?? "udalost"}`,
                title: unescapeIcs(current.SUMMARY?.value || "Událost bez názvu"),
                startsAt: start.iso,
                endsAt: end.iso,
                allDay: start.allDay,
                location: current.LOCATION?.value ? unescapeIcs(current.LOCATION.value) : null,
                source: "ics",
              });
            }
          }
        }
      }
      current = null;
      continue;
    }
    if (!current) {
      continue;
    }
    const separator = line.indexOf(":");
    if (separator <= 0) {
      continue;
    }
    const left = line.slice(0, separator);
    const value = line.slice(separator + 1);
    const [name, ...paramParts] = left.split(";");
    if (!name) {
      continue;
    }
    current[name.toUpperCase()] = { params: paramParts.join(";"), value };
  }

  return events.sort((left, right) => left.startsAt.localeCompare(right.startsAt));
}
