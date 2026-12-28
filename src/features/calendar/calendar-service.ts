import type { CurrentUser } from "@/lib/current-user";
import { isModuleEnabled } from "@/lib/modules";
import { loadCalendarEvents, upcomingEvents } from "@/lib/adapters/calendar";

export async function getOwnCalendar(user: CurrentUser, searchParams?: URLSearchParams) {
  if (!(await isModuleEnabled("calendar"))) {
    return { disabled: true as const };
  }
  const fromRaw = searchParams?.get("from");
  const toRaw = searchParams?.get("to");
  const from = fromRaw ? new Date(fromRaw) : new Date(Date.now() - 24 * 60 * 60 * 1000);
  const to = toRaw ? new Date(toRaw) : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
  const result = await loadCalendarEvents(
    { id: user.id, email: user.email },
    {
      from: Number.isNaN(from.getTime()) ? new Date(Date.now() - 24 * 60 * 60 * 1000) : from,
      to: Number.isNaN(to.getTime()) ? new Date(Date.now() + 60 * 24 * 60 * 60 * 1000) : to,
    },
  );
  return {
    disabled: false as const,
    ...result,
    upcoming: upcomingEvents(result.data, 8),
  };
}
