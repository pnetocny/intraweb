import { apiError, apiSuccess } from "@/lib/api-error";
import {
  DEFAULT_APPEARANCE,
  getSiteAppearance,
  parseAppearance,
  validateAppearanceTokens,
  type AppearanceTokens,
} from "@/lib/appearance";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { parseAppThemeSetting, readDefaultTheme } from "@/lib/theme";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }

  const appearance = await getSiteAppearance();
  return apiSuccess({
    data: {
      siteName: appearance.siteName,
      logoPath: appearance.logoPath,
      faviconPath: appearance.faviconPath,
      tokens: appearance.tokens ?? DEFAULT_APPEARANCE,
      defaultTheme: appearance.defaultTheme,
    },
  });
}

export async function PATCH(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  if (user.role !== "ADMIN") {
    return apiError("FORBIDDEN");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "body", issue: "invalid_json" }],
    });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError("VALIDATION_ERROR");
  }

  const record = body as Record<string, unknown>;
  const reset = record.reset === true;
  const siteName = typeof record.siteName === "string" ? record.siteName.trim() : "";

  if (!reset && siteName.length === 0) {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "siteName", issue: "required" }],
    });
  }

  let tokens: AppearanceTokens | null = null;
  if (!reset) {
    const parsed = parseAppearance({
      brandPrimary: record.brandPrimary,
      brandSecondary: record.brandSecondary,
      brandAccent: record.brandAccent,
    });
    if (!parsed) {
      return apiError("VALIDATION_ERROR", {
        details: [{ field: "tokens", issue: "invalid_hex" }],
      });
    }
    const valid = validateAppearanceTokens(parsed);
    if (!valid.ok) {
      return apiError("VALIDATION_ERROR", {
        message: "Barvy nesplňují kontrast WCAG AA 4.5:1 vůči bílému textu.",
        details: [{ field: "tokens", issue: valid.issue }],
      });
    }
    tokens = parsed;
  }

  const current = await prisma.siteSettings.findUnique({ where: { id: 1 } });
  const requestedTheme = "defaultTheme" in record ? parseAppThemeSetting(record.defaultTheme) : readDefaultTheme(current?.appearance);
  if ("defaultTheme" in record && record.defaultTheme !== "light" && record.defaultTheme !== "dark" && record.defaultTheme !== "system") {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "defaultTheme", issue: "invalid" }],
    });
  }
  const appearanceJson = reset
    ? { defaultTheme: requestedTheme }
    : tokens
      ? { ...tokens, defaultTheme: requestedTheme }
      : { defaultTheme: requestedTheme };

  const updated = await prisma.siteSettings.update({
    where: { id: 1 },
    data: {
      siteName: reset ? (await getSiteAppearance()).siteName : siteName,
      appearance: appearanceJson,
      updatedById: user.id,
    },
  });

  await writeAuditLog({
    actorId: user.id,
    action: reset ? "APPEARANCE_RESET" : "APPEARANCE_UPDATE",
    entityType: "SiteSettings",
    entityId: "1",
    payload: reset ? { reset: true } : { siteName, tokens },
  });

  return apiSuccess({
    data: {
      siteName: updated.siteName,
      tokens: parseAppearance(updated.appearance) ?? DEFAULT_APPEARANCE,
      defaultTheme: readDefaultTheme(updated.appearance),
    },
  });
}
