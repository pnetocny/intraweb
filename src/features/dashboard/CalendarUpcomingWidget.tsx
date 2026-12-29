import Link from "next/link";
import { MockModeBadge } from "@/components/shared/MockModeBadge";
import { DegradedNotice } from "@/components/shared/DegradedNotice";
import type { CalendarEvent } from "@/lib/adapters/calendar";
import { formatPragueDateTime } from "@/lib/prague-time";

export function CalendarUpcomingWidget({
  events,
  mock,
  message,
}: {
  events: CalendarEvent[];
  mock: boolean;
  message: string | null;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Nejbližší události</h2>
        <MockModeBadge visible={mock} />
      </div>
      <div className="mt-2">
        <DegradedNotice message={message} />
      </div>
      {events.length === 0 ? (
        <p className="mt-3 text-[length:14px] text-[var(--text-muted)]">Žádné nadcházející události.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {events.map((event) => (
            <li key={event.id} className="text-[length:14px] text-[var(--text-primary)]">
              {event.href ? (
                <Link href={event.href} className="font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
                  {event.title}
                </Link>
              ) : (
                event.title
              )}
              <span className="block text-[length:12px] text-[var(--text-muted)]">
                {event.allDay ? "Celý den" : formatPragueDateTime(new Date(event.startsAt))}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/kalendar" className="mt-3 inline-block text-[length:14px] text-[var(--brand-primary)] underline-offset-4 hover:underline">
        Otevřít kalendář
      </Link>
    </div>
  );
}
