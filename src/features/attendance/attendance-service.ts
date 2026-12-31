import { apiError } from "@/lib/api-error";
import type { CurrentUser } from "@/lib/current-user";
import { isModuleEnabled } from "@/lib/modules";
import {
  loadAttendanceMonth,
  loadAttendanceToday,
  loadTeamAttendanceToday,
} from "@/lib/adapters/giriton";

export const ATTENDANCE_MIN_YEAR = 2000;
export const ATTENDANCE_MAX_YEAR = 2100;

export type AttendanceYearMonthResult =
  | { ok: true; year: number; month: number }
  | { ok: false; field: "year" | "month"; issue: string; message: string };

export function parseAttendanceYearMonth(
  searchParams: URLSearchParams,
  now = new Date(),
): AttendanceYearMonthResult {
  const yearRaw = searchParams.get("year");
  const monthRaw = searchParams.get("month");

  let year = now.getFullYear();
  if (yearRaw !== null && yearRaw.trim() !== "") {
    if (!/^\d{4}$/.test(yearRaw.trim())) {
      return {
        ok: false,
        field: "year",
        issue: "invalid_year",
        message: `Rok musí být celé číslo v rozmezí ${ATTENDANCE_MIN_YEAR}–${ATTENDANCE_MAX_YEAR}.`,
      };
    }
    const parsedYear = Number(yearRaw.trim());
    if (!Number.isInteger(parsedYear) || parsedYear < ATTENDANCE_MIN_YEAR || parsedYear > ATTENDANCE_MAX_YEAR) {
      return {
        ok: false,
        field: "year",
        issue: "out_of_range",
        message: `Rok musí být celé číslo v rozmezí ${ATTENDANCE_MIN_YEAR}–${ATTENDANCE_MAX_YEAR}.`,
      };
    }
    year = parsedYear;
  }

  let month = now.getMonth() + 1;
  if (monthRaw !== null && monthRaw.trim() !== "") {
    if (!/^\d{1,2}$/.test(monthRaw.trim())) {
      return {
        ok: false,
        field: "month",
        issue: "invalid_month",
        message: "Měsíc musí být celé číslo od 1 do 12.",
      };
    }
    const parsedMonth = Number(monthRaw.trim());
    if (!Number.isInteger(parsedMonth) || parsedMonth < 1 || parsedMonth > 12) {
      return {
        ok: false,
        field: "month",
        issue: "out_of_range",
        message: "Měsíc musí být celé číslo od 1 do 12.",
      };
    }
    month = parsedMonth;
  }

  return { ok: true, year, month };
}

export function rejectForeignAttendanceQuery(user: CurrentUser, searchParams: URLSearchParams): Response | null {
  const foreignUserId = searchParams.get("userId");
  if (foreignUserId && foreignUserId !== user.id) {
    return apiError("FORBIDDEN", {
      message: "Docházku lze číst jen pro přihlášeného uživatele.",
      details: [{ field: "userId", issue: "foreign_user" }],
    });
  }
  const foreignEmployee = searchParams.get("employeeExternalId") ?? searchParams.get("employeeId");
  if (foreignEmployee && foreignEmployee !== user.email && foreignEmployee !== user.id) {
    return apiError("FORBIDDEN", {
      message: "Docházku lze číst jen pro přihlášeného uživatele.",
      details: [{ field: "employeeExternalId", issue: "foreign_user" }],
    });
  }
  return null;
}

export async function getOwnAttendance(user: CurrentUser, searchParams: URLSearchParams) {
  if (!(await isModuleEnabled("attendance"))) {
    return { disabled: true as const, invalid: false as const };
  }
  const parsed = parseAttendanceYearMonth(searchParams);
  if (!parsed.ok) {
    return {
      disabled: false as const,
      invalid: true as const,
      field: parsed.field,
      issue: parsed.issue,
      message: parsed.message,
    };
  }
  const { year, month } = parsed;
  const employeeExternalId = user.email;
  const [today, monthSummary] = await Promise.all([
    loadAttendanceToday(employeeExternalId),
    loadAttendanceMonth(employeeExternalId, year, month),
  ]);

  const isTeamLeader = user.groups.some((group) => group.category === "position" && group.code === "TEAM_LEADER");
  const team = isTeamLeader ? await loadTeamAttendanceToday(employeeExternalId) : null;

  return {
    disabled: false as const,
    invalid: false as const,
    today,
    month: monthSummary,
    team,
  };
}
