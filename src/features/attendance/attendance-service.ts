import { apiError } from "@/lib/api-error";
import type { CurrentUser } from "@/lib/current-user";
import { isModuleEnabled } from "@/lib/modules";
import {
  loadAttendanceMonth,
  loadAttendanceToday,
  loadTeamAttendanceToday,
} from "@/lib/adapters/giriton";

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
    return { disabled: true as const };
  }
  const now = new Date();
  const year = Number(searchParams.get("year") ?? now.getFullYear());
  const month = Number(searchParams.get("month") ?? now.getMonth() + 1);
  const employeeExternalId = user.email;
  const [today, monthSummary] = await Promise.all([
    loadAttendanceToday(employeeExternalId),
    loadAttendanceMonth(employeeExternalId, year, month),
  ]);

  const isTeamLeader = user.groups.some((group) => group.category === "position" && group.code === "TEAM_LEADER");
  const team = isTeamLeader ? await loadTeamAttendanceToday(employeeExternalId) : null;

  return {
    disabled: false as const,
    today,
    month: monthSummary,
    team,
  };
}
