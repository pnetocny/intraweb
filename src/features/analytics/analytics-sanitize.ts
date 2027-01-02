import { createHash } from "node:crypto";
import { z } from "zod";
import { pragueTodayIsoDate } from "@/lib/prague-time";
import {
  createPiiSession,
  isLikelyPaymentCardNumber,
  isValidCzechBirthNumber,
} from "@/lib/rag/pii-filter";

export const ANALYTICS_EVENT_TYPES = [
  "PAGE_VIEW",
  "PAGE_LEAVE",
  "CLICK",
  "SEARCH",
  "CHAT_QUERY",
  "DOC_OPEN",
  "DOC_DOWNLOAD",
] as const;

export type AnalyticsEventTypeValue = (typeof ANALYTICS_EVENT_TYPES)[number];

export const ANALYTICS_DEVICE_TYPES = ["desktop", "tablet", "mobile"] as const;
export type AnalyticsDeviceType = (typeof ANALYTICS_DEVICE_TYPES)[number];

export const ANALYTICS_TARGET_TYPES = [
  "QUICK_LINK",
  "NAV",
  "DOCUMENT",
  "ARTICLE",
  "PAGE",
  "CHAT_CITATION",
  "POLL",
  "SEARCH",
  "CHAT",
] as const;
export type AnalyticsTargetType = (typeof ANALYTICS_TARGET_TYPES)[number];

export const ANALYTICS_RANGES = ["7d", "30d", "90d", "365d"] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export const ANALYTICS_DEVICE_FILTERS = ["all", "desktop", "mobile"] as const;
export type AnalyticsDeviceFilter = (typeof ANALYTICS_DEVICE_FILTERS)[number];

export const MAX_PATH_LENGTH = 255;
export const MAX_LABEL_LENGTH = 120;
export const MAX_DURATION_SECONDS = 3600;
export const MIN_GROUP_PRIVACY_THRESHOLD = 3;

const SECRET_STRIP_PATTERNS: RegExp[] = [
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /(?<![A-Za-z0-9._-])AQ\.[0-9A-Za-z._-]{16,}/g,
  /\bsk-(?:proj-|live-|test-)?[0-9A-Za-z_-]{16,}\b/g,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/g,
  /(?:heslo|password|passwd|pwd)\s*[:=]\s*[^\s,;)\]"']{4,}/gi,
];

const BIRTH_NUMBER_CANDIDATE_RE =
  /(?<![A-Za-z0-9/-])(?<!\d\.)(\d{6}\/\d{3,4}|\d{10})(?![A-Za-z0-9/-])(?!\.\d)/g;

const PAYMENT_CARD_CANDIDATE_RE =
  /(?<![A-Za-z0-9/])(?:\d[\s-]?){12,18}\d(?![A-Za-z0-9/])/g;

const MASK_PLACEHOLDER_RE = /\[(UCET|EMAIL|TELEFON|DATUM_NAROZENI)_\d+\]/g;

/**
 * Vytvoří anonymizovaný hash relace kombinací denně rotované soli (Europe/Prague)
 * a identifikátoru relace ze sessionStorage.
 */
export function hashAnalyticsSession(rawSessionId: string, now = new Date()): string {
  const daySalt = pragueTodayIsoDate(now);
  const secret = process.env.AUTH_SECRET?.trim() || "intraweb-analytics-session-salt";
  const cleaned = rawSessionId.trim().slice(0, 128) || "anonymous";
  return createHash("sha256")
    .update(`${secret}:${daySalt}:${cleaned}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Normalizuje interní cestu portálu.
 * Povoluje výhradně relativní cesty začínající jedním lomítkem `/`,
 * odstraní query string a fragment, zkrátí na max. 255 znaků.
 */
export function normalizeInternalPath(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return null;
  }
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) {
    return null;
  }
  if (trimmed.includes("://")) {
    return null;
  }

  const withoutHash = trimmed.split("#")[0] ?? "";
  const withoutQuery = withoutHash.split("?")[0] ?? "";
  if (!withoutQuery || !withoutQuery.startsWith("/") || withoutQuery.startsWith("//")) {
    return null;
  }

  let decoded = withoutQuery;
  try {
    decoded = decodeURIComponent(withoutQuery);
  } catch {
    return null;
  }
  if (decoded.includes("..") || decoded.includes("\\") || /[\u0000-\u001f\u007f]/.test(decoded)) {
    return null;
  }

  let normalized = withoutQuery.replace(/\/{2,}/g, "/");
  if (normalized.length > 1 && normalized.endsWith("/")) {
    normalized = normalized.slice(0, -1);
  }
  if (!normalized.startsWith("/")) {
    return null;
  }

  return normalized.slice(0, MAX_PATH_LENGTH);
}

/**
 * Cesty, které se nezapisují jako běžná návštěvnost portálu.
 */
export function isExcludedAnalyticsPath(normalizedPath: string): boolean {
  return (
    normalizedPath === "/sprava/statistiky" ||
    normalizedPath.startsWith("/sprava/statistiky/") ||
    normalizedPath === "/api" ||
    normalizedPath.startsWith("/api/")
  );
}

/**
 * Ořeže dobu strávenou na stránce na bezpečný interval 0–3600 sekund.
 */
export function clampDurationSeconds(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  return Math.max(0, Math.min(MAX_DURATION_SECONDS, Math.round(value)));
}

/**
 * Odstraní citlivé PII (e-maily, telefony, rodná čísla, platební karty, bankovní účty, tajemství)
 * a zkrátí popisek nebo vyhledávaný dotaz na max. 120 znaků.
 */
export function sanitizeAnalyticsLabel(
  raw: string | null | undefined,
  options?: { lowercase?: boolean },
): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const initial = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!initial) {
    return null;
  }

  let sanitized = initial;
  let hadPii = false;

  for (const pattern of SECRET_STRIP_PATTERNS) {
    sanitized = sanitized.replace(pattern, () => {
      hadPii = true;
      return " ";
    });
  }

  sanitized = sanitized.replace(PAYMENT_CARD_CANDIDATE_RE, (match) => {
    const digits = match.replace(/[\s-]/g, "");
    if (isLikelyPaymentCardNumber(digits)) {
      hadPii = true;
      return " ";
    }
    return match;
  });

  sanitized = sanitized.replace(BIRTH_NUMBER_CANDIDATE_RE, (match, candidate: string) => {
    if (candidate && isValidCzechBirthNumber(candidate)) {
      hadPii = true;
      return " ";
    }
    return match;
  });

  const piiSession = createPiiSession();
  const masked = piiSession.mask(sanitized);
  if (piiSession.maskedCount() > 0) {
    hadPii = true;
  }
  sanitized = masked.replace(MASK_PLACEHOLDER_RE, " ");

  sanitized = sanitized.replace(/\s+/g, " ").trim();
  if (!sanitized) {
    return hadPii ? "[skryto]" : null;
  }

  if (options?.lowercase) {
    sanitized = sanitized.toLocaleLowerCase("cs-CZ");
  }

  return sanitized.slice(0, MAX_LABEL_LENGTH);
}

export const AnalyticsEventPayloadSchema = z.object({
  eventType: z.enum(ANALYTICS_EVENT_TYPES),
  sessionId: z.string().trim().min(4).max(128).optional(),
  path: z.string().min(1).max(1024),
  referrerPath: z.string().max(1024).optional().nullable(),
  targetLabel: z.string().max(500).optional().nullable(),
  targetType: z.enum(ANALYTICS_TARGET_TYPES).optional().nullable(),
  durationSeconds: z.number().finite().optional().nullable(),
  resultCount: z.number().int().min(0).max(100000).optional().nullable(),
  deviceType: z.enum(ANALYTICS_DEVICE_TYPES).optional().nullable(),
});

export type AnalyticsEventPayload = z.infer<typeof AnalyticsEventPayloadSchema>;

export function parseAnalyticsRange(raw: string | null | undefined): AnalyticsRange {
  if (raw === "7d" || raw === "30d" || raw === "90d" || raw === "365d") {
    return raw;
  }
  return "30d";
}

export function parseAnalyticsDeviceFilter(raw: string | null | undefined): AnalyticsDeviceFilter {
  if (raw === "desktop" || raw === "mobile") {
    return raw;
  }
  return "all";
}

export function analyticsRangeDays(range: AnalyticsRange): number {
  switch (range) {
    case "7d":
      return 7;
    case "30d":
      return 30;
    case "90d":
      return 90;
    case "365d":
      return 365;
  }
}
