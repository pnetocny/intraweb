export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { SectionHeroBanner } from "@/components/shared/SectionHeroBanner";
import { EmptyState } from "@/components/shared/EmptyState";
import { MockModeBadge } from "@/components/shared/MockModeBadge";
import { DegradedNotice } from "@/components/shared/DegradedNotice";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { getOwnCalendar } from "@/features/calendar/calendar-service";
import { formatPragueDateTime } from "@/lib/prague-time";

export default async function CalendarPage() {
  const user = await requirePortalUser();
  await requireEnabledModule("calendar");
  const calendar = await getOwnCalendar(user);
  if (calendar.disabled) {
    return <EmptyState title="Kalendář není dostupný" description="Modul kalendáře je vypnutý." />;
  }

  return (
    <div className="flex flex-col gap-6">
      <SectionHeroBanner sectionKey="calendar" className="" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Kalendář" description="Nejbližší firemní události v časové zóně Europe/Prague." />
        <MockModeBadge visible={calendar.mock} />
      </div>
      <DegradedNotice message={calendar.message} />
      {calendar.data.length === 0 ? (
        <EmptyState title="Žádné události" description="V kalendáři zatím nejsou žádné události k zobrazení." />
      ) : (
        <ul className="flex flex-col gap-3">
          {calendar.data.map((event) => (
            <li
              key={event.id}
              className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3"
            >
              <p className="text-[length:16px] font-semibold text-[var(--text-primary)]">{event.title}</p>
              <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">
                {event.allDay
                  ? `Celý den · ${formatPragueDateTime(new Date(event.startsAt)).slice(0, 10)}`
                  : `${formatPragueDateTime(new Date(event.startsAt))} – ${formatPragueDateTime(new Date(event.endsAt))}`}
              </p>
              {event.location ? (
                <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">{event.location}</p>
              ) : null}
              {event.description ? (
                <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">{event.description}</p>
              ) : null}
              {event.href ? (
                <a
                  href={event.href}
                  className="mt-2 inline-block text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
                >
                  Otevřít pokyny
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
