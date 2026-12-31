import { PRAGUE_TIME_ZONE, resolveTimeZone, zonedLocalToUtc } from "@/lib/prague-time";
import type { CalendarEvent } from "@/lib/adapters/calendar/types";

type ParsedIcsDate = {
  iso: string;
  date: Date;
  allDay: boolean;
  isUtc: boolean;
  zone: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateKey: string;
};

type RawEventProp = {
  params: string;
  value: string;
};

type RawVEvent = {
  single: Record<string, RawEventProp>;
  exdates: RawEventProp[];
};

const MAX_RRULE_INSTANCES = 500;
const MAX_RRULE_STEPS = 2000;

const ICS_WEEKDAYS: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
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

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function buildDateFromLocalParts(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  isUtc: boolean,
  zone: string,
): Date {
  if (isUtc) {
    return new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  }
  return zonedLocalToUtc(year, month, day, hour, minute, second, zone);
}

function parseIcsDate(value: string, params: string): ParsedIcsDate | null {
  const trimmed = value.trim();
  const tzMatch = /(?:^|;)TZID=([^;:]+)/i.exec(params);
  const rawTzid = tzMatch?.[1]?.replace(/^"|"$/g, "") ?? null;
  const resolvedZone = resolveTimeZone(rawTzid, PRAGUE_TIME_ZONE);
  const isDateOnly = /(?:^|;)VALUE=DATE(?:;|$)/i.test(params) || /^\d{8}$/.test(trimmed);

  if (isDateOnly) {
    const match = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
    if (!match) {
      return null;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!year || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const start = zonedLocalToUtc(year, month, day, 0, 0, 0, PRAGUE_TIME_ZONE);
    return {
      iso: start.toISOString(),
      date: start,
      allDay: true,
      isUtc: false,
      zone: PRAGUE_TIME_ZONE,
      year,
      month,
      day,
      hour: 0,
      minute: 0,
      second: 0,
      dateKey: `${year}${pad2(month)}${pad2(day)}`,
    };
  }

  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const isUtc = match[7] === "Z";
  const date = buildDateFromLocalParts(year, month, day, hour, minute, second, isUtc, resolvedZone);
  return {
    iso: date.toISOString(),
    date,
    allDay: false,
    isUtc,
    zone: isUtc ? "UTC" : resolvedZone,
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateKey: `${year}${pad2(month)}${pad2(day)}`,
  };
}

function unescapeIcs(value: string): string {
  return value.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addUtcDays(year: number, month: number, day: number, deltaDays: number): {
  year: number;
  month: number;
  day: number;
} {
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

type ParsedRRule = {
  freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  count: number | null;
  until: Date | null;
  byDay: number[];
  byMonthDay: number[];
};

function parseRRule(rawValue: string): ParsedRRule | null {
  const parts: Record<string, string> = {};
  for (const segment of rawValue.trim().split(";")) {
    const eq = segment.indexOf("=");
    if (eq <= 0) {
      continue;
    }
    const key = segment.slice(0, eq).trim().toUpperCase();
    const val = segment.slice(eq + 1).trim();
    if (key && val) {
      parts[key] = val;
    }
  }
  const freq = parts.FREQ?.toUpperCase();
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY" && freq !== "YEARLY") {
    return null;
  }

  const intervalRaw = Number(parts.INTERVAL ?? "1");
  const interval = Number.isInteger(intervalRaw) && intervalRaw >= 1 ? Math.min(intervalRaw, 366) : 1;

  let count: number | null = null;
  if (parts.COUNT !== undefined) {
    const parsedCount = Number(parts.COUNT);
    if (Number.isInteger(parsedCount) && parsedCount >= 1) {
      count = Math.min(parsedCount, MAX_RRULE_INSTANCES);
    }
  }

  let until: Date | null = null;
  if (parts.UNTIL) {
    const parsedUntil = parseIcsDate(parts.UNTIL, "");
    if (parsedUntil) {
      until = parsedUntil.allDay
        ? new Date(parsedUntil.date.getTime() + 24 * 60 * 60 * 1000 - 1)
        : parsedUntil.date;
    }
  }

  const byDay: number[] = [];
  if (parts.BYDAY) {
    for (const token of parts.BYDAY.split(",")) {
      const code = token.trim().toUpperCase().slice(-2);
      const dayNum = ICS_WEEKDAYS[code];
      if (dayNum !== undefined && !byDay.includes(dayNum)) {
        byDay.push(dayNum);
      }
    }
    byDay.sort((a, b) => a - b);
  }

  const byMonthDay: number[] = [];
  if (parts.BYMONTHDAY) {
    for (const token of parts.BYMONTHDAY.split(",")) {
      const num = Number(token.trim());
      if (Number.isInteger(num) && num >= 1 && num <= 31 && !byMonthDay.includes(num)) {
        byMonthDay.push(num);
      }
    }
    byMonthDay.sort((a, b) => a - b);
  }

  return { freq, interval, count, until, byDay, byMonthDay };
}

function expandRRuleStarts(
  start: ParsedIcsDate,
  rule: ParsedRRule,
  range: { from: Date; to: Date },
  durationMs: number,
): Array<{ date: Date; dateKey: string }> {
  const results: Array<{ date: Date; dateKey: string }> = [];
  const hardEnd = rule.until && rule.until < range.to ? rule.until : range.to;
  let generatedCount = 0;

  const pushCandidate = (year: number, month: number, day: number): "ok" | "stop" => {
    const candidate = buildDateFromLocalParts(
      year,
      month,
      day,
      start.hour,
      start.minute,
      start.second,
      start.isUtc,
      start.zone,
    );
    if (candidate.getTime() < start.date.getTime()) {
      return "ok";
    }
    if (candidate.getTime() > hardEnd.getTime()) {
      return "stop";
    }
    generatedCount += 1;
    if (rule.count !== null && generatedCount > rule.count) {
      return "stop";
    }
    const candidateEnd = new Date(candidate.getTime() + durationMs);
    if (candidateEnd >= range.from && candidate <= range.to) {
      results.push({
        date: candidate,
        dateKey: `${year}${pad2(month)}${pad2(day)}`,
      });
      if (results.length >= MAX_RRULE_INSTANCES) {
        return "stop";
      }
    }
    return "ok";
  };

  if (rule.freq === "DAILY") {
    for (let step = 0; step < MAX_RRULE_STEPS; step += 1) {
      const next = addUtcDays(start.year, start.month, start.day, step * rule.interval);
      if (pushCandidate(next.year, next.month, next.day) === "stop") {
        break;
      }
    }
    return results;
  }

  if (rule.freq === "WEEKLY") {
    const startUtc = new Date(Date.UTC(start.year, start.month - 1, start.day));
    const startDow = startUtc.getUTCDay();
    const targetDays = rule.byDay.length > 0 ? rule.byDay : [startDow];
    // Počátek týdne (neděle = 0)
    const weekStart = addUtcDays(start.year, start.month, start.day, -startDow);

    outer: for (let step = 0; step < MAX_RRULE_STEPS; step += 1) {
      const base = addUtcDays(weekStart.year, weekStart.month, weekStart.day, step * 7 * rule.interval);
      for (const dow of targetDays) {
        const dayParts = addUtcDays(base.year, base.month, base.day, dow);
        if (pushCandidate(dayParts.year, dayParts.month, dayParts.day) === "stop") {
          break outer;
        }
      }
    }
    return results;
  }

  if (rule.freq === "MONTHLY") {
    const targetMonthDays = rule.byMonthDay.length > 0 ? rule.byMonthDay : [start.day];
    outer: for (let step = 0; step < MAX_RRULE_STEPS; step += 1) {
      const totalMonths = start.year * 12 + (start.month - 1) + step * rule.interval;
      const year = Math.floor(totalMonths / 12);
      const month = (totalMonths % 12) + 1;
      const dim = daysInMonth(year, month);
      for (const day of targetMonthDays) {
        if (day > dim) {
          continue;
        }
        if (pushCandidate(year, month, day) === "stop") {
          break outer;
        }
      }
    }
    return results;
  }

  // YEARLY
  for (let step = 0; step < MAX_RRULE_STEPS; step += 1) {
    const year = start.year + step * rule.interval;
    const dim = daysInMonth(year, start.month);
    if (start.day > dim) {
      continue;
    }
    if (pushCandidate(year, start.month, start.day) === "stop") {
      break;
    }
  }
  return results;
}

function parseExdateSets(exdates: RawEventProp[]): {
  isoSet: Set<string>;
  dateKeySet: Set<string>;
} {
  const isoSet = new Set<string>();
  const dateKeySet = new Set<string>();
  for (const prop of exdates) {
    for (const part of prop.value.split(",")) {
      const parsed = parseIcsDate(part, prop.params);
      if (!parsed) {
        continue;
      }
      isoSet.add(parsed.iso);
      if (parsed.allDay) {
        dateKeySet.add(parsed.dateKey);
      }
    }
  }
  return { isoSet, dateKeySet };
}

export function parseIcsEvents(raw: string, range: { from: Date; to: Date }): CalendarEvent[] {
  const lines = unfoldIcs(raw);
  const rawEvents: RawVEvent[] = [];
  let current: RawVEvent | null = null;

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      current = { single: {}, exdates: [] };
      continue;
    }
    if (line === "END:VEVENT") {
      if (current) {
        rawEvents.push(current);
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
    const upperName = name.toUpperCase();
    const params = paramParts.join(";");
    if (upperName === "EXDATE") {
      current.exdates.push({ params, value });
    } else {
      current.single[upperName] = { params, value };
    }
  }

  // Zaznamenáme zrušené instance opakujících se událostí (RECURRENCE-ID + STATUS:CANCELLED)
  const cancelledRecurrences = new Set<string>();
  for (const item of rawEvents) {
    const status = item.single.STATUS?.value.trim().toUpperCase();
    const uid = item.single.UID?.value.trim();
    const recProp = item.single["RECURRENCE-ID"];
    if (status === "CANCELLED" && uid && recProp) {
      const parsed = parseIcsDate(recProp.value, recProp.params);
      if (parsed) {
        cancelledRecurrences.add(`${uid}|${parsed.iso}`);
        cancelledRecurrences.add(`${uid}|${parsed.dateKey}`);
      }
    }
  }

  const events: CalendarEvent[] = [];

  for (const item of rawEvents) {
    const status = item.single.STATUS?.value.trim().toUpperCase();
    if (status === "CANCELLED") {
      continue;
    }

    const startRaw = item.single.DTSTART;
    if (!startRaw) {
      continue;
    }
    const start = parseIcsDate(startRaw.value, startRaw.params);
    if (!start) {
      continue;
    }
    const endRaw = item.single.DTEND;
    const end = endRaw ? parseIcsDate(endRaw.value, endRaw.params) : start;
    if (!end) {
      continue;
    }

    const durationMs = Math.max(0, end.date.getTime() - start.date.getTime());
    const baseUid = item.single.UID?.value.trim() || `${start.iso}-${item.single.SUMMARY?.value ?? "udalost"}`;
    const title = unescapeIcs(item.single.SUMMARY?.value || "Událost bez názvu");
    const location = item.single.LOCATION?.value ? unescapeIcs(item.single.LOCATION.value) : null;
    const rruleRaw = item.single.RRULE?.value;

    if (rruleRaw) {
      const parsedRule = parseRRule(rruleRaw);
      if (parsedRule) {
        const { isoSet, dateKeySet } = parseExdateSets(item.exdates);
        const occurrences = expandRRuleStarts(start, parsedRule, range, durationMs);
        for (const occurrence of occurrences) {
          const occIso = occurrence.date.toISOString();
          if (
            isoSet.has(occIso) ||
            dateKeySet.has(occurrence.dateKey) ||
            cancelledRecurrences.has(`${baseUid}|${occIso}`) ||
            cancelledRecurrences.has(`${baseUid}|${occurrence.dateKey}`)
          ) {
            continue;
          }
          const occEnd = new Date(occurrence.date.getTime() + durationMs);
          events.push({
            id: `${baseUid}::${occIso}`,
            title,
            startsAt: occIso,
            endsAt: occEnd.toISOString(),
            allDay: start.allDay,
            location,
            source: "ics",
          });
        }
        continue;
      }
    }

    if (end.date >= range.from && start.date <= range.to) {
      events.push({
        id: baseUid,
        title,
        startsAt: start.iso,
        endsAt: end.iso,
        allDay: start.allDay,
        location,
        source: "ics",
      });
    }
  }

  return events.sort((left, right) => left.startsAt.localeCompare(right.startsAt));
}
