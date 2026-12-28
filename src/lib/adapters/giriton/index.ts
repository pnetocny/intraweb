import { pragueDateParts } from "@/lib/prague-time";
import { readCacheJson, writeCacheJson } from "@/lib/adapters/cache";
import { sanitizeIntegrationError } from "@/lib/adapters/sanitize";
import { recordIntegrationError, recordIntegrationSuccess } from "@/lib/adapters/sync-state";
import { liveGiritonAdapter, readGiritonLiveConfig } from "@/lib/adapters/giriton/live";
import { mockGiritonAdapter } from "@/lib/adapters/giriton/mock";
import type {
  AttendanceMonth,
  AttendanceResult,
  AttendanceToday,
  GiritonAdapter,
} from "@/lib/adapters/giriton/types";

export type { AttendanceMonth, AttendanceResult, AttendanceToday, GiritonAdapter } from "@/lib/adapters/giriton/types";
export { ATTENDANCE_STATUS_LABELS } from "@/lib/adapters/giriton/types";
export { mockGiritonAdapter } from "@/lib/adapters/giriton/mock";
export { GiritonLiveConfigError, readGiritonLiveConfig } from "@/lib/adapters/giriton/live";

export function getGiritonMode(): "mock" | "live" {
  const mode = (process.env.GIRITON_MODE ?? "mock").trim().toLowerCase();
  if (mode === "mock" || mode === "live") {
    return mode;
  }
  throw new Error("GIRITON_MODE musí být mock nebo live.");
}

export function getGiritonAdapter(): GiritonAdapter {
  const mode = getGiritonMode();
  if (mode === "live") {
    readGiritonLiveConfig();
    return liveGiritonAdapter;
  }
  return mockGiritonAdapter;
}

function cacheTtlSec(): number {
  const value = Number(process.env.GIRITON_CACHE_TTL_SEC ?? 120);
  return Number.isFinite(value) && value > 0 ? value : 120;
}

async function withCache<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const cached = await readCacheJson<T>(key);
  if (cached) {
    return cached;
  }
  const fresh = await loader();
  await writeCacheJson(key, fresh, cacheTtlSec());
  return fresh;
}

function degradedToday(employeeExternalId: string): AttendanceToday {
  return {
    employeeExternalId,
    date: `${pragueDateParts(new Date()).year}-${pragueDateParts(new Date()).month}-${pragueDateParts(new Date()).day}`,
    status: "UNKNOWN",
    arrivedAt: null,
    leftAt: null,
    source: getGiritonMode() === "mock" ? "mock" : "giriton",
  };
}

export async function loadAttendanceToday(employeeExternalId: string): Promise<AttendanceResult<AttendanceToday>> {
  const mock = getGiritonMode() === "mock";
  try {
    const adapter = getGiritonAdapter();
    const data = mock
      ? await adapter.getTodayStatus(employeeExternalId)
      : await withCache(`intraweb:giriton:today:${employeeExternalId}`, () => adapter.getTodayStatus(employeeExternalId));
    await recordIntegrationSuccess("giriton", employeeExternalId);
    return { data, degraded: false, mock, message: null };
  } catch (error) {
    await recordIntegrationError("giriton", sanitizeIntegrationError(error));
    const cached = await readCacheJson<AttendanceToday>(`intraweb:giriton:today:${employeeExternalId}`);
    if (cached) {
      return {
        data: cached,
        degraded: true,
        mock,
        message: "Giriton je nedostupný, zobrazuje se poslední uložený stav.",
      };
    }
    return {
      data: degradedToday(employeeExternalId),
      degraded: true,
      mock,
      message: sanitizeIntegrationError(error),
    };
  }
}

export async function loadAttendanceMonth(
  employeeExternalId: string,
  year: number,
  month: number,
): Promise<AttendanceResult<AttendanceMonth>> {
  const mock = getGiritonMode() === "mock";
  try {
    const adapter = getGiritonAdapter();
    const data = mock
      ? await adapter.getMonthSummary(employeeExternalId, year, month)
      : await withCache(`intraweb:giriton:month:${employeeExternalId}:${year}-${month}`, () =>
          adapter.getMonthSummary(employeeExternalId, year, month),
        );
    await recordIntegrationSuccess("giriton", employeeExternalId);
    return { data, degraded: false, mock, message: null };
  } catch (error) {
    await recordIntegrationError("giriton", sanitizeIntegrationError(error));
    return {
      data: {
        employeeExternalId,
        year,
        month,
        presentDays: 0,
        homeOfficeDays: 0,
        vacationDays: 0,
        sickDays: 0,
        absentDays: 0,
        source: mock ? "mock" : "giriton",
      },
      degraded: true,
      mock,
      message: sanitizeIntegrationError(error),
    };
  }
}

export async function loadTeamAttendanceToday(
  managerExternalId: string,
): Promise<AttendanceResult<AttendanceToday[]>> {
  const mock = getGiritonMode() === "mock";
  try {
    const adapter = getGiritonAdapter();
    const data = await adapter.listTeamToday(managerExternalId);
    await recordIntegrationSuccess("giriton", managerExternalId);
    return { data, degraded: false, mock, message: null };
  } catch (error) {
    await recordIntegrationError("giriton", sanitizeIntegrationError(error));
    return {
      data: [],
      degraded: true,
      mock,
      message: sanitizeIntegrationError(error),
    };
  }
}
