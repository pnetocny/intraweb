import { prisma } from "@/lib/db";
import { isHexColor, meetsWcagAa } from "@/lib/contrast";
import {
  BRAND_FOREGROUND,
  DEFAULT_APPEARANCE,
  DEFAULT_FAVICON_PATH,
  DEFAULT_LOGO_PATH,
  DEFAULT_SITE_NAME,
  type AppearanceTokens,
} from "@/lib/appearance-tokens";
import { readDefaultTheme } from "@/lib/theme";

export {
  BRAND_FOREGROUND,
  DEFAULT_APPEARANCE,
  DEFAULT_FAVICON_PATH,
  DEFAULT_LOGO_PATH,
  DEFAULT_SITE_NAME,
  type AppearanceTokens,
};

export type SiteAppearance = {
  siteName: string;
  logoPath: string | null;
  faviconPath: string | null;
  tokens: AppearanceTokens | null;
  defaultTheme: "light" | "dark" | "system";
};

function readToken(value: unknown, fallback: string): string {
  return typeof value === "string" && isHexColor(value) ? value.toLowerCase() : fallback;
}

export function parseAppearance(value: unknown): AppearanceTokens | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const brandPrimary = readToken(record.brandPrimary, "");
  const brandSecondary = readToken(record.brandSecondary, "");
  const brandAccent = readToken(record.brandAccent, "");
  if (!brandPrimary || !brandSecondary || !brandAccent) {
    return null;
  }
  return { brandPrimary, brandSecondary, brandAccent };
}

export function validateAppearanceTokens(tokens: AppearanceTokens): { ok: true } | { ok: false; issue: string } {
  if (!isHexColor(tokens.brandPrimary) || !isHexColor(tokens.brandSecondary) || !isHexColor(tokens.brandAccent)) {
    return { ok: false, issue: "invalid_hex" };
  }
  if (
    !meetsWcagAa(BRAND_FOREGROUND, tokens.brandPrimary) ||
    !meetsWcagAa(BRAND_FOREGROUND, tokens.brandSecondary) ||
    !meetsWcagAa(BRAND_FOREGROUND, tokens.brandAccent)
  ) {
    return { ok: false, issue: "contrast" };
  }
  return { ok: true };
}

export async function getSiteAppearance(): Promise<SiteAppearance> {
  const settings = await prisma.siteSettings.findUnique({ where: { id: 1 } });
  return {
    siteName: settings?.siteName ?? DEFAULT_SITE_NAME,
    logoPath: settings?.logoPath ?? DEFAULT_LOGO_PATH,
    faviconPath: settings?.faviconPath ?? DEFAULT_FAVICON_PATH,
    tokens: parseAppearance(settings?.appearance ?? null),
    defaultTheme: readDefaultTheme(settings?.appearance ?? null),
  };
}

export function appearanceStyle(tokens: AppearanceTokens | null): Record<string, string> | undefined {
  if (!tokens) {
    return undefined;
  }
  return {
    "--brand-primary": tokens.brandPrimary,
    "--brand-secondary": tokens.brandSecondary,
    "--brand-accent": tokens.brandAccent,
    "--focus-ring": tokens.brandPrimary,
  };
}
