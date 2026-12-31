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
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 120;
}

function staleCacheTtlSec(): number {
  const value = Number(process.env.GIRITON_STALE_TTL_SEC ?? 86400);
  const fallback = Math.max(cacheTtlSec() * 30, 3600);
  return Number.isFinite(value) && value > cacheTtlSec() ? Math.floor(value) : fallback;
}

export function giritonCacheKeys(scope: string): { freshKey: string; staleKey: string } {
  return {
    freshKey: `intraweb:giriton:fresh:${scope}`,
    staleKey: `intraweb:giriton:stale:${scope}`,
  };
}

async function withFreshAndStaleCache<T>(
  keys: { freshKey: string; staleKey: string },
  loader: () => Promise<T>,
): Promise<T> {
  const cached = await readCacheJson<T>(keys.freshKey);
  if (cached) {
    return cached;
  }
  const fresh = await loader();
  await Promise.all([
    writeCacheJson(keys.freshKey, fresh, cacheTtlSec()),
    writeCacheJson(keys.staleKey, fresh, staleCacheTtlSec()),
  ]);
  return fresh;
}

function degradedToday(employeeExternalId: string): AttendanceToday {
  const parts = pragueDateParts(new Date());
  return {
    employeeExternalId,
    date: `${parts.year}-${parts.month}-${parts.day}`,
    status: "UNKNOWN",
    arrivedAt: null,
    leftAt: null,
    source: getGiritonMode() === "mock" ? "mock" : "giriton",
  };
}

export async function loadAttendanceToday(employeeExternalId: string): Promise<AttendanceResult<AttendanceToday>> {
  const mock = getGiritonMode() === "mock";
  const keys = giritonCacheKeys(`today:${employeeExternalId}`);
  try {
    const adapter = getGiritonAdapter();
    const data = mock
      ? await adapter.getTodayStatus(employeeExternalId)
      : await withFreshAndStaleCache(keys, () => adapter.getTodayStatus(employeeExternalId));
    await recordIntegrationSuccess("giriton", employeeExternalId);
    return { data, degraded: false, mock, message: null };
  } catch (error) {
    await recordIntegrationError("giriton", sanitizeIntegrationError(error));
    const stale = await readCacheJson<AttendanceToday>(keys.staleKey);
    if (stale) {
      return {
        data: stale,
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
  const keys = giritonCacheKeys(`month:${employeeExternalId}:${year}-${month}`);
  try {
    const adapter = getGiritonAdapter();
    const data = mock
      ? await adapter.getMonthSummary(employeeExternalId, year, month)
      : await withFreshAndStaleCache(keys, () => adapter.getMonthSummary(employeeExternalId, year, month));
    await recordIntegrationSuccess("giriton", employeeExternalId);
    return { data, degraded: false, mock, message: null };
  } catch (error) {
    await recordIntegrationError("giriton", sanitizeIntegrationError(error));
    const stale = await readCacheJson<AttendanceMonth>(keys.staleKey);
    if (stale) {
      return {
        data: stale,
        degraded: true,
        mock,
        message: "Giriton je nedostupný, zobrazuje se poslední uložený měsíční přehled.",
      };
    }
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
  const keys = giritonCacheKeys(`team:${managerExternalId}`);
  try {
    const adapter = getGiritonAdapter();
    const data = mock
      ? await adapter.listTeamToday(managerExternalId)
      : await withFreshAndStaleCache(keys, () => adapter.listTeamToday(managerExternalId));
    await recordIntegrationSuccess("giriton", managerExternalId);
    return { data, degraded: false, mock, message: null };
  } catch (error) {
    await recordIntegrationError("giriton", sanitizeIntegrationError(error));
    const stale = await readCacheJson<AttendanceToday[]>(keys.staleKey);
    if (stale) {
      return {
        data: stale,
        degraded: true,
        mock,
        message: "Giriton je nedostupný, zobrazuje se poslední uložený stav týmu.",
      };
    }
    return {
      data: [],
      degraded: true,
      mock,
      message: sanitizeIntegrationError(error),
    };
  }
}
