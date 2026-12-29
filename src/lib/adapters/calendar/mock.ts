import { pragueTodayIsoDate, PRAGUE_TIME_ZONE, zonedLocalToUtc } from "@/lib/prague-time";
import type { CalendarAdapter, CalendarEvent } from "@/lib/adapters/calendar/types";

function addDaysIso(isoDate: string, days: number): { year: number; month: number; day: number } {
  const [year, month, day] = isoDate.split("-").map((part) => Number(part));
  const utc = Date.UTC(year ?? 2026, (month ?? 1) - 1, (day ?? 1) + days);
  const shifted = new Date(utc);
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

function pragueIso(year: number, month: number, day: number, hour: number, minute: number): string {
  return zonedLocalToUtc(year, month, day, hour, minute, 0, PRAGUE_TIME_ZONE).toISOString();
}

export function buildMockCalendarEvents(now = new Date()): CalendarEvent[] {
  const today = pragueTodayIsoDate(now);
  const day1 = addDaysIso(today, 1);
  const day2 = addDaysIso(today, 2);
  const day3 = addDaysIso(today, 3);
  const day7 = addDaysIso(today, 7);
  const day14 = addDaysIso(today, 14);

  return [
    {
      id: "mock-porada-vedeni",
      title: "Porada vedení",
      startsAt: pragueIso(day1.year, day1.month, day1.day, 9, 0),
      endsAt: pragueIso(day1.year, day1.month, day1.day, 10, 0),
      allDay: false,
      location: "Zasedací místnost Zlín, Za Dvorem",
      source: "mock",
      href: "/stranky/pobocka-zlin-za-dvorem",
      description: "Podklady k poradě najdete na stránce pobočky Zlín, Za Dvorem.",
    },
    {
      id: "mock-skoleni-bozp",
      title: "Školení BOZP",
      startsAt: pragueIso(day2.year, day2.month, day2.day, 0, 0),
      endsAt: pragueIso(day3.year, day3.month, day3.day, 0, 0),
      allDay: true,
      location: null,
      source: "mock",
      href: "/aktuality/aktualizace-smernice-bozp",
      description: "Povinné pokyny ke školení jsou v aktualitě o aktualizaci směrnice.",
    },
    {
      id: "mock-teambuilding",
      title: "Firemní teambuilding",
      startsAt: pragueIso(day14.year, day14.month, day14.day, 9, 0),
      endsAt: pragueIso(day14.year, day14.month, day14.day, 18, 0),
      allDay: false,
      location: "Zlín, Za Dvorem",
      source: "mock",
      href: "/aktuality/pozvanka-teambuilding",
      description: "Pozvánka a pokyny k dopravě jsou v aktualitě o teambuildingu.",
    },
    {
      id: "mock-tymova-synchronizace",
      title: "Týmová synchronizace DID",
      startsAt: pragueIso(day7.year, day7.month, day7.day, 14, 0),
      endsAt: pragueIso(day7.year, day7.month, day7.day, 15, 0),
      allDay: false,
      location: "Online",
      source: "mock",
    },
  ];
}

export const mockCalendarAdapter: CalendarAdapter = {
  async listEvents(range) {
    return buildMockCalendarEvents().filter((event) => {
      const startsAt = new Date(event.startsAt);
      const endsAt = new Date(event.endsAt);
      return endsAt >= range.from && startsAt <= range.to;
    });
  },
};
