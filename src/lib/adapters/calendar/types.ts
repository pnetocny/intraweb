export type CalendarEvent = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  location: string | null;
  source: "google" | "ics" | "mock";
  href?: string | null;
  description?: string | null;
};

export type CalendarUser = {
  id: string;
  email: string;
};

export type CalendarResult = {
  data: CalendarEvent[];
  degraded: boolean;
  mock: boolean;
  message: string | null;
};

export interface CalendarAdapter {
  listEvents(range: { from: Date; to: Date }, user: CalendarUser): Promise<CalendarEvent[]>;
}
