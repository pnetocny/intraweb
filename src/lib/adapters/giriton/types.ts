export type AttendanceStatus = "PRESENT" | "ABSENT" | "HOME_OFFICE" | "VACATION" | "SICK" | "UNKNOWN";

export type AttendanceToday = {
  employeeExternalId: string;
  date: string;
  status: AttendanceStatus;
  arrivedAt: string | null;
  leftAt: string | null;
  source: "giriton" | "mock";
};

export type AttendanceMonth = {
  employeeExternalId: string;
  year: number;
  month: number;
  presentDays: number;
  homeOfficeDays: number;
  vacationDays: number;
  sickDays: number;
  absentDays: number;
  source: "giriton" | "mock";
};

export type AttendanceResult<T> = {
  data: T;
  degraded: boolean;
  mock: boolean;
  message: string | null;
};

export interface GiritonAdapter {
  getTodayStatus(employeeExternalId: string): Promise<AttendanceToday>;
  getMonthSummary(employeeExternalId: string, year: number, month: number): Promise<AttendanceMonth>;
  listTeamToday(managerExternalId: string): Promise<AttendanceToday[]>;
}

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: "Přítomen",
  ABSENT: "Nepřítomen",
  HOME_OFFICE: "Home office",
  VACATION: "Dovolená",
  SICK: "Nemoc",
  UNKNOWN: "Neznámý stav",
};
