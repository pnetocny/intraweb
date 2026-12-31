import { z } from "zod";
import { isUuid } from "@/lib/uuid";

export const HOME_HERO_ENTITY_ID = "00000000-0000-4000-8000-000000000001";

export const HERO_HEIGHT_MIN = 120;
export const HERO_HEIGHT_MAX = 420;
export const HERO_MOBILE_MAX_HEIGHT_PX = 180;
export const DEFAULT_HOME_HERO_HEIGHT_PX = 240;
export const DEFAULT_PAGE_HERO_HEIGHT_PX = 220;

export const HERO_HEIGHT_PRESETS = [
  { label: "Malá (160 px)", value: 160 },
  { label: "Střední (240 px)", value: 240 },
  { label: "Velká (320 px)", value: 320 },
] as const;

export const HERO_POSITIONS = ["top", "center", "bottom"] as const;
export type HeroPosition = (typeof HERO_POSITIONS)[number];

export const HERO_POSITION_LABELS: Record<HeroPosition, string> = {
  top: "Horní část",
  center: "Střed",
  bottom: "Spodní část",
};

export const LATEST_NEWS_LIMIT_MIN = 1;
export const LATEST_NEWS_LIMIT_MAX = 24;
export const DEFAULT_LATEST_NEWS_LIMIT = 6;

export const heroHeightSchema = z
  .number()
  .int()
  .min(HERO_HEIGHT_MIN)
  .max(HERO_HEIGHT_MAX);

export const heroPositionSchema = z.enum(HERO_POSITIONS);

export const latestNewsLimitSchema = z
  .number()
  .int()
  .min(LATEST_NEWS_LIMIT_MIN)
  .max(LATEST_NEWS_LIMIT_MAX);

export const heroMediaIdSchema = z
  .string()
  .refine((value) => isUuid(value), { message: "invalid_uuid" });

export function parseHeroHeightPx(value: unknown, fallback: number): number | null {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  const numeric = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  const parsed = heroHeightSchema.safeParse(numeric);
  return parsed.success ? parsed.data : null;
}

export function parseHeroPosition(value: unknown, fallback: HeroPosition = "center"): HeroPosition {
  const parsed = heroPositionSchema.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

export function validateOptionalHeroPosition(value: unknown): { ok: true; value: HeroPosition | null } | { ok: false } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: null };
  }
  const parsed = heroPositionSchema.safeParse(value);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false };
}

export function parseLatestNewsLimit(value: unknown): number | null {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  const parsed = latestNewsLimitSchema.safeParse(numeric);
  return parsed.success ? parsed.data : null;
}

export function sanitizeHeroText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.slice(0, maxLength);
}
