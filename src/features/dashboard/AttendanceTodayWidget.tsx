import Link from "next/link";
import { MockModeBadge } from "@/components/shared/MockModeBadge";
import { DegradedNotice } from "@/components/shared/DegradedNotice";
import { ATTENDANCE_STATUS_LABELS, type AttendanceResult, type AttendanceToday } from "@/lib/adapters/giriton";

export function AttendanceTodayWidget({ result }: { result: AttendanceResult<AttendanceToday> }) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Docházka dnes</h2>
        <MockModeBadge visible={result.mock} />
      </div>
      <div className="mt-2">
        <DegradedNotice message={result.message} />
      </div>
      <p className="mt-3 text-[length:16px] text-[var(--text-primary)]">
        {ATTENDANCE_STATUS_LABELS[result.data.status]}
        {result.data.arrivedAt ? ` · příchod ${result.data.arrivedAt}` : ""}
      </p>
      <Link href="/dochazka" className="mt-3 inline-block text-[length:14px] text-[var(--brand-primary)] underline-offset-4 hover:underline">
        Otevřít docházku
      </Link>
    </div>
  );
}
