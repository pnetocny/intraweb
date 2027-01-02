import { prisma } from "@/lib/db";

const DEFAULT_ANALYTICS_RETENTION_DAYS = 365;
const MIN_ANALYTICS_RETENTION_DAYS = 7;
const MAX_ANALYTICS_RETENTION_DAYS = 3650;

export function getAnalyticsRetentionDays(): number {
  const raw = process.env.ANALYTICS_RETENTION_DAYS;
  if (!raw) {
    return DEFAULT_ANALYTICS_RETENTION_DAYS;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_ANALYTICS_RETENTION_DAYS;
  }
  return Math.max(MIN_ANALYTICS_RETENTION_DAYS, Math.min(MAX_ANALYTICS_RETENTION_DAYS, parsed));
}

/**
 * Volitelná pomocná funkce pro smazání analytických událostí starších než N dní.
 * Nespouští se automatickým cronem; volá se ručně z administrace či CLI skriptu.
 */
export async function purgeExpiredAnalyticsEvents(retentionDays = getAnalyticsRetentionDays()): Promise<{
  deletedCount: number;
  cutoffDate: Date;
  retentionDays: number;
}> {
  const clampedDays = Math.max(
    MIN_ANALYTICS_RETENTION_DAYS,
    Math.min(MAX_ANALYTICS_RETENTION_DAYS, Math.round(retentionDays)),
  );
  const cutoffDate = new Date(Date.now() - clampedDays * 24 * 60 * 60 * 1000);
  const result = await prisma.analyticsEvent.deleteMany({
    where: {
      createdAt: { lt: cutoffDate },
    },
  });
  return {
    deletedCount: result.count,
    cutoffDate,
    retentionDays: clampedDays,
  };
}
