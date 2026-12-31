import { pragueTodayIsoDate } from "@/lib/prague-time";
import type { AttendanceMonth, AttendanceStatus, AttendanceToday, GiritonAdapter } from "@/lib/adapters/giriton/types";

const LIVE_TIMEOUT_MS = 5000;
const RETRY_DELAY_MS = 200;

export class GiritonLiveConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GiritonLiveConfigError";
  }
}

export function readGiritonLiveConfig(): { baseUrl: string; token: string; timeoutMs: number } {
  const baseUrl = process.env.GIRITON_BASE_URL?.trim() ?? "";
  const token = process.env.GIRITON_API_TOKEN?.trim() ?? "";
  if (!baseUrl || !token) {
    throw new GiritonLiveConfigError("GIRITON_MODE=live vyžaduje GIRITON_BASE_URL a GIRITON_API_TOKEN.");
  }
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new GiritonLiveConfigError("GIRITON_BASE_URL není platná URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new GiritonLiveConfigError("GIRITON_BASE_URL musí používat https://.");
  }
  const timeoutFromEnv = Number(process.env.GIRITON_TIMEOUT_MS ?? LIVE_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(timeoutFromEnv) ? Math.min(Math.max(timeoutFromEnv, 1000), LIVE_TIMEOUT_MS) : LIVE_TIMEOUT_MS;
  return { baseUrl: parsed.toString().replace(/\/$/, ""), token, timeoutMs };
}

function asStatus(value: unknown): AttendanceStatus {
  if (
    value === "PRESENT" ||
    value === "ABSENT" ||
    value === "HOME_OFFICE" ||
    value === "VACATION" ||
    value === "SICK" ||
    value === "UNKNOWN"
  ) {
    return value;
  }
  return "UNKNOWN";
}

function isRetryableNetworkTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const text = `${error.name} ${error.message}`.toLowerCase();
  return (
    text.includes("aborterror") ||
    text.includes("timeouterror") ||
    text.includes("timed out") ||
    text.includes("etimedout") ||
    text.includes("econnreset") ||
    text.includes("fetch failed")
  );
}

async function fetchOnce(url: string, token: string, timeoutMs: number): Promise<unknown> {
  const response = await fetch(url, {
    method: "GET",
    redirect: "manual",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (response.status >= 300 && response.status < 400) {
    throw new Error("Giriton odpověď nesmí přesměrovávat.");
  }
  if (!response.ok) {
    throw new Error(`Giriton vrátil HTTP ${response.status}.`);
  }
  return response.json() as Promise<unknown>;
}

async function giritonGet(path: string): Promise<unknown> {
  const config = readGiritonLiveConfig();
  const url = `${config.baseUrl}${path}`;
  try {
    return await fetchOnce(url, config.token, config.timeoutMs);
  } catch (error) {
    if (!isRetryableNetworkTimeout(error)) {
      throw error;
    }
    const delayMs = Number(process.env.GIRITON_RETRY_DELAY_MS ?? RETRY_DELAY_MS);
    if (Number.isFinite(delayMs) && delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(delayMs, 1000)));
    }
    return fetchOnce(url, config.token, config.timeoutMs);
  }
}

function mapToday(employeeExternalId: string, payload: unknown): AttendanceToday {
  const row = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  return {
    employeeExternalId,
    date: typeof row.date === "string" ? row.date : pragueTodayIsoDate(),
    status: asStatus(row.status),
    arrivedAt: typeof row.arrivedAt === "string" ? row.arrivedAt : null,
    leftAt: typeof row.leftAt === "string" ? row.leftAt : null,
    source: "giriton",
  };
}

export const liveGiritonAdapter: GiritonAdapter = {
  async getTodayStatus(employeeExternalId) {
    const payload = await giritonGet(`/attendance/today?employeeId=${encodeURIComponent(employeeExternalId)}`);
    return mapToday(employeeExternalId, payload);
  },

  async getMonthSummary(employeeExternalId, year, month) {
    const payload = await giritonGet(
      `/attendance/month?employeeId=${encodeURIComponent(employeeExternalId)}&year=${year}&month=${month}`,
    );
    const row = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
    const summary: AttendanceMonth = {
      employeeExternalId,
      year,
      month,
      presentDays: typeof row.presentDays === "number" ? row.presentDays : 0,
      homeOfficeDays: typeof row.homeOfficeDays === "number" ? row.homeOfficeDays : 0,
      vacationDays: typeof row.vacationDays === "number" ? row.vacationDays : 0,
      sickDays: typeof row.sickDays === "number" ? row.sickDays : 0,
      absentDays: typeof row.absentDays === "number" ? row.absentDays : 0,
      source: "giriton",
    };
    return summary;
  },

  async listTeamToday(managerExternalId) {
    const payload = await giritonGet(`/attendance/team?managerId=${encodeURIComponent(managerExternalId)}`);
    if (!Array.isArray(payload)) {
      return [];
    }
    return payload.map((item, index) => {
      const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      const employeeExternalId =
        typeof row.employeeExternalId === "string" ? row.employeeExternalId : `${managerExternalId}:${index}`;
      return mapToday(employeeExternalId, row);
    });
  },
};
