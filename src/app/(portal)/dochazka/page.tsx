export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { SectionHeroBanner } from "@/components/shared/SectionHeroBanner";
import { EmptyState } from "@/components/shared/EmptyState";
import { MockModeBadge } from "@/components/shared/MockModeBadge";
import { DegradedNotice } from "@/components/shared/DegradedNotice";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { getOwnAttendance } from "@/features/attendance/attendance-service";
import { ATTENDANCE_STATUS_LABELS } from "@/lib/adapters/giriton";

export default async function AttendancePage() {
  const user = await requirePortalUser();
  await requireEnabledModule("attendance");
  const attendance = await getOwnAttendance(user, new URLSearchParams());
  if (attendance.disabled || attendance.invalid) {
    return (
      <EmptyState title="Docházka není dostupná" description="Modul docházky je vypnutý." />
    );
  }

  const today = attendance.today.data;

  return (
    <div className="flex flex-col gap-6">
      <SectionHeroBanner sectionKey="attendance" className="" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Docházka" description="Dnešní stav a měsíční souhrn přihlášeného uživatele." />
        <MockModeBadge visible={attendance.today.mock} />
      </div>
      <DegradedNotice message={attendance.today.message ?? attendance.month.message} />
      <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Dnes</h2>
        <dl className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <dt className="text-[length:12px] font-medium text-[var(--text-muted)]">Datum</dt>
            <dd className="text-[length:16px] text-[var(--text-primary)]">{today.date}</dd>
          </div>
          <div>
            <dt className="text-[length:12px] font-medium text-[var(--text-muted)]">Stav</dt>
            <dd className="text-[length:16px] text-[var(--text-primary)]">{ATTENDANCE_STATUS_LABELS[today.status]}</dd>
          </div>
          <div>
            <dt className="text-[length:12px] font-medium text-[var(--text-muted)]">Příchod</dt>
            <dd className="text-[length:16px] text-[var(--text-primary)]">{today.arrivedAt ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[length:12px] font-medium text-[var(--text-muted)]">Odchod</dt>
            <dd className="text-[length:16px] text-[var(--text-primary)]">{today.leftAt ?? "—"}</dd>
          </div>
        </dl>
      </section>
      <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Měsíční souhrn</h2>
        <ul className="mt-3 grid gap-2 md:grid-cols-2">
          <li className="text-[length:14px] text-[var(--text-primary)]">Přítomnost: {attendance.month.data.presentDays} dní</li>
          <li className="text-[length:14px] text-[var(--text-primary)]">Home office: {attendance.month.data.homeOfficeDays} dní</li>
          <li className="text-[length:14px] text-[var(--text-primary)]">Dovolená: {attendance.month.data.vacationDays} dní</li>
          <li className="text-[length:14px] text-[var(--text-primary)]">Nemoc: {attendance.month.data.sickDays} dní</li>
          <li className="text-[length:14px] text-[var(--text-primary)]">Nepřítomnost: {attendance.month.data.absentDays} dní</li>
        </ul>
      </section>
      {attendance.team ? (
        <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
          <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Tým dnes</h2>
          {attendance.team.data.length === 0 ? (
            <p className="mt-2 text-[length:14px] text-[var(--text-muted)]">Týmový přehled teď není k dispozici.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {attendance.team.data.map((row) => (
                <li key={row.employeeExternalId} className="text-[length:14px] text-[var(--text-primary)]">
                  {row.employeeExternalId}: {ATTENDANCE_STATUS_LABELS[row.status]}
                  {row.arrivedAt ? `, příchod ${row.arrivedAt}` : ""}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
