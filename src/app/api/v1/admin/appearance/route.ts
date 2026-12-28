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
import { Prisma } from "@/generated/prisma/client";
import { isErrorResponse, requireUser } from "@/lib/require-user";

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

  const updated = await prisma.siteSettings.update({
    where: { id: 1 },
    data: {
      siteName: reset ? (await getSiteAppearance()).siteName : siteName,
      appearance: reset || !tokens ? Prisma.DbNull : tokens,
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
    },
  });
}
