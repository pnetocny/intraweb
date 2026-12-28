import { isPragueWeekend, pragueTodayIsoDate } from "@/lib/prague-time";
import type { AttendanceMonth, AttendanceToday, GiritonAdapter } from "@/lib/adapters/giriton/types";

type MockProfile = {
  status: AttendanceToday["status"];
  arrivedAt: string | null;
  month: Omit<AttendanceMonth, "employeeExternalId" | "year" | "month" | "source">;
};

const MOCK_BY_EMAIL: Record<string, MockProfile> = {
  "t1@intraweb.local": {
    status: "PRESENT",
    arrivedAt: "07:52",
    month: { presentDays: 16, homeOfficeDays: 2, vacationDays: 1, sickDays: 0, absentDays: 1 },
  },
  "t2@intraweb.local": {
    status: "HOME_OFFICE",
    arrivedAt: "08:05",
    month: { presentDays: 8, homeOfficeDays: 10, vacationDays: 0, sickDays: 1, absentDays: 1 },
  },
  "t3@intraweb.local": {
    status: "VACATION",
    arrivedAt: null,
    month: { presentDays: 10, homeOfficeDays: 1, vacationDays: 8, sickDays: 0, absentDays: 1 },
  },
  "t4@intraweb.local": {
    status: "PRESENT",
    arrivedAt: "08:10",
    month: { presentDays: 15, homeOfficeDays: 3, vacationDays: 1, sickDays: 0, absentDays: 1 },
  },
  "t5@intraweb.local": {
    status: "PRESENT",
    arrivedAt: "08:00",
    month: { presentDays: 14, homeOfficeDays: 4, vacationDays: 1, sickDays: 0, absentDays: 1 },
  },
};

function profileFor(employeeExternalId: string): MockProfile {
  return (
    MOCK_BY_EMAIL[employeeExternalId] ?? {
      status: "UNKNOWN",
      arrivedAt: null,
      month: { presentDays: 0, homeOfficeDays: 0, vacationDays: 0, sickDays: 0, absentDays: 0 },
    }
  );
}

function todayFor(employeeExternalId: string, now = new Date()): AttendanceToday {
  const date = pragueTodayIsoDate(now);
  if (isPragueWeekend(now)) {
    return {
      employeeExternalId,
      date,
      status: "ABSENT",
      arrivedAt: null,
      leftAt: null,
      source: "mock",
    };
  }
  const profile = profileFor(employeeExternalId);
  return {
    employeeExternalId,
    date,
    status: profile.status,
    arrivedAt: profile.arrivedAt,
    leftAt: null,
    source: "mock",
  };
}

export const mockGiritonAdapter: GiritonAdapter = {
  async getTodayStatus(employeeExternalId) {
    return todayFor(employeeExternalId);
  },

  async getMonthSummary(employeeExternalId, year, month) {
    const profile = profileFor(employeeExternalId);
    return {
      employeeExternalId,
      year,
      month,
      ...profile.month,
      source: "mock",
    };
  },

  async listTeamToday(managerExternalId) {
    const manager = todayFor(managerExternalId);
    if (managerExternalId !== "t1@intraweb.local" && managerExternalId !== "t4@intraweb.local") {
      return [manager];
    }
    const teamEmails =
      managerExternalId === "t1@intraweb.local"
        ? ["t1@intraweb.local", "t3@intraweb.local"]
        : ["t4@intraweb.local", "t5@intraweb.local"];
    return teamEmails.map((email) => todayFor(email));
  },
};
