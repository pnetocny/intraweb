import type { CurrentUser } from "@/lib/current-user";
import { isModuleEnabled } from "@/lib/modules";
import { defaultCalendarRange, loadCalendarEvents, upcomingEvents } from "@/lib/adapters/calendar";

export async function getOwnCalendar(user: CurrentUser, searchParams?: URLSearchParams) {
  if (!(await isModuleEnabled("calendar"))) {
    return { disabled: true as const };
  }
  const fallback = defaultCalendarRange();
  const fromRaw = searchParams?.get("from");
  const toRaw = searchParams?.get("to");
  const parsedFrom = fromRaw ? new Date(fromRaw) : fallback.from;
  const parsedTo = toRaw ? new Date(toRaw) : fallback.to;
  const result = await loadCalendarEvents(
    { id: user.id, email: user.email },
    {
      from: Number.isNaN(parsedFrom.getTime()) ? fallback.from : parsedFrom,
      to: Number.isNaN(parsedTo.getTime()) ? fallback.to : parsedTo,
    },
  );
  return {
    disabled: false as const,
    ...result,
    upcoming: upcomingEvents(result.data, 8),
  };
}
