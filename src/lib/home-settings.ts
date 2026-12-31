import { z } from "zod";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import type { CurrentUser } from "@/lib/current-user";
import { validateAndAttachMediaIds } from "@/features/media/media-service";
import {
  DEFAULT_HOME_HERO_HEIGHT_PX,
  DEFAULT_LATEST_NEWS_LIMIT,
  HERO_HEIGHT_MAX,
  HERO_HEIGHT_MIN,
  HERO_POSITIONS,
  HOME_HERO_ENTITY_ID,
  LATEST_NEWS_LIMIT_MAX,
  LATEST_NEWS_LIMIT_MIN,
  heroMediaIdSchema,
  parseHeroHeightPx,
  parseHeroPosition,
  parseLatestNewsLimit,
  sanitizeHeroText,
  type HeroPosition,
} from "@/lib/hero-config";
import { getGlobalDashboardLayout, saveGlobalDashboardLayout } from "@/lib/dashboard-layout";
import { parseWidgets, type DashboardWidget } from "@/lib/dashboard-widgets";
import { getMandatoryNewsSettings, updateMandatoryNewsSettings } from "@/lib/news-settings";
import {
  MAX_MANDATORY_COUNTDOWN_SECONDS,
  MIN_MANDATORY_COUNTDOWN_SECONDS,
} from "@/lib/mandatory-snooze";

export type HomeHeroSettings = {
  mediaId: string | null;
  url: string | null;
  heightPx: number;
  position: HeroPosition;
  alt: string | null;
  title: string | null;
  subtitle: string | null;
};

export type HomeSettings = {
  hero: HomeHeroSettings;
  latestNewsLimit: number;
};

export type AdminHomeSettingsData = HomeSettings & {
  globalWidgets: DashboardWidget[];
  mandatoryReminderMinutes: number;
  mandatoryModalCountdownSeconds: number;
};

function settingsRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>) };
  }
  return {};
}

export const adminHomeSettingsPatchSchema = z.object({
  heroMediaId: z.union([heroMediaIdSchema, z.null()]).optional(),
  heroHeightPx: z.number().int().min(HERO_HEIGHT_MIN).max(HERO_HEIGHT_MAX).optional(),
  heroPosition: z.enum(HERO_POSITIONS).optional(),
  heroAlt: z.string().max(240).nullable().optional(),
  heroTitle: z.string().max(120).nullable().optional(),
  heroSubtitle: z.string().max(240).nullable().optional(),
  latestNewsLimit: z.number().int().min(LATEST_NEWS_LIMIT_MIN).max(LATEST_NEWS_LIMIT_MAX).optional(),
  globalWidgets: z.array(z.record(z.string(), z.unknown())).optional(),
  mandatoryModalCountdownSeconds: z
    .number()
    .int()
    .min(MIN_MANDATORY_COUNTDOWN_SECONDS)
    .max(MAX_MANDATORY_COUNTDOWN_SECONDS)
    .optional(),
  mandatoryReminderMinutes: z.number().int().min(0).max(1440).optional(),
});

export type AdminHomeSettingsPatch = z.infer<typeof adminHomeSettingsPatchSchema>;

export async function getHomeSettings(): Promise<HomeSettings> {
  const [site, dashboardConfig] = await Promise.all([
    prisma.siteSettings.findUnique({
      where: { id: 1 },
      select: {
        homeHeroMediaId: true,
        homeHeroHeightPx: true,
        homeHeroPosition: true,
        homeHeroAlt: true,
        homeHeroTitle: true,
        homeHeroSubtitle: true,
      },
    }),
    prisma.moduleConfig.findUnique({
      where: { moduleKey: "dashboard" },
      select: { settings: true },
    }),
  ]);

  let validMediaId: string | null = null;
  if (site?.homeHeroMediaId) {
    const asset = await prisma.mediaAsset.findFirst({
      where: { id: site.homeHeroMediaId, deletedAt: null },
      select: { id: true },
    });
    if (asset) {
      validMediaId = asset.id;
    }
  }

  const latestNewsLimit =
    parseLatestNewsLimit(settingsRecord(dashboardConfig?.settings).latestNewsLimit) ?? DEFAULT_LATEST_NEWS_LIMIT;

  return {
    hero: {
      mediaId: validMediaId,
      url: validMediaId ? `/api/v1/media/${validMediaId}` : null,
      heightPx: parseHeroHeightPx(site?.homeHeroHeightPx, DEFAULT_HOME_HERO_HEIGHT_PX) ?? DEFAULT_HOME_HERO_HEIGHT_PX,
      position: parseHeroPosition(site?.homeHeroPosition, "center"),
      alt: site?.homeHeroAlt ?? null,
      title: site?.homeHeroTitle ?? null,
      subtitle: site?.homeHeroSubtitle ?? null,
    },
    latestNewsLimit,
  };
}

export async function getAdminHomeSettings(): Promise<AdminHomeSettingsData> {
  const [home, globalWidgets, mandatory] = await Promise.all([
    getHomeSettings(),
    getGlobalDashboardLayout(),
    getMandatoryNewsSettings(),
  ]);
  return {
    ...home,
    globalWidgets,
    mandatoryReminderMinutes: mandatory.mandatoryReminderMinutes,
    mandatoryModalCountdownSeconds: mandatory.mandatoryModalCountdownSeconds,
  };
}

export async function updateAdminHomeSettings(
  user: CurrentUser,
  rawInput: unknown,
): Promise<
  | { ok: true; data: AdminHomeSettingsData }
  | { ok: false; code: "FORBIDDEN" | "VALIDATION_ERROR"; field?: string; message?: string }
> {
  if (user.role !== "ADMIN") {
    return { ok: false, code: "FORBIDDEN" };
  }
  const parsed = adminHomeSettingsPatchSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const field = firstIssue?.path.map(String).join(".") || "settings";
    let message = "Zadané nastavení domovské stránky není platné.";
    if (field === "heroHeightPx") {
      message = `Výška hero banneru musí být celé číslo od ${HERO_HEIGHT_MIN} do ${HERO_HEIGHT_MAX} px.`;
    } else if (field === "heroPosition") {
      message = "Pozice výřezu musí být top, center nebo bottom.";
    } else if (field === "latestNewsLimit") {
      message = `Počet posledních aktualit musí být celé číslo od ${LATEST_NEWS_LIMIT_MIN} do ${LATEST_NEWS_LIMIT_MAX}.`;
    } else if (field === "mandatoryModalCountdownSeconds") {
      message = `Odpočet před možností odložit musí být celé číslo od ${MIN_MANDATORY_COUNTDOWN_SECONDS} do ${MAX_MANDATORY_COUNTDOWN_SECONDS} sekund.`;
    } else if (field === "mandatoryReminderMinutes") {
      message = "Interval připomenutí musí být celé číslo od 0 do 1440 minut.";
    } else if (field === "heroMediaId") {
      message = "Vybraný obrázek hero banneru nebyl nalezen.";
    }
    return { ok: false, code: "VALIDATION_ERROR", field, message };
  }

  const input = parsed.data;
  if (input.heroMediaId !== undefined && input.heroMediaId !== null) {
    const attach = await validateAndAttachMediaIds({
      user,
      entityType: "DASHBOARD_WIDGET",
      entityId: HOME_HERO_ENTITY_ID,
      mediaIds: [input.heroMediaId],
    });
    if (!attach.ok) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        field: "heroMediaId",
        message: "Vybraný obrázek hero banneru nebyl nalezen nebo k němu nemáte oprávnění.",
      };
    }
  }

  const siteData: Prisma.SiteSettingsUpdateInput = {};
  if (input.heroMediaId !== undefined) {
    siteData.homeHeroMediaId = input.heroMediaId;
  }
  if (input.heroHeightPx !== undefined) {
    siteData.homeHeroHeightPx = input.heroHeightPx;
  }
  if (input.heroPosition !== undefined) {
    siteData.homeHeroPosition = input.heroPosition;
  }
  if (input.heroAlt !== undefined) {
    siteData.homeHeroAlt = sanitizeHeroText(input.heroAlt, 240);
  }
  if (input.heroTitle !== undefined) {
    siteData.homeHeroTitle = sanitizeHeroText(input.heroTitle, 120);
  }
  if (input.heroSubtitle !== undefined) {
    siteData.homeHeroSubtitle = sanitizeHeroText(input.heroSubtitle, 240);
  }
  if (Object.keys(siteData).length > 0) {
    siteData.updatedBy = { connect: { id: user.id } };
    await prisma.siteSettings.update({
      where: { id: 1 },
      data: siteData,
    });
  }

  if (input.latestNewsLimit !== undefined) {
    const current = await prisma.moduleConfig.findUnique({
      where: { moduleKey: "dashboard" },
      select: { settings: true },
    });
    const settings = settingsRecord(current?.settings);
    settings.latestNewsLimit = input.latestNewsLimit;
    await prisma.moduleConfig.update({
      where: { moduleKey: "dashboard" },
      data: {
        settings: settings as Prisma.InputJsonValue,
        updatedById: user.id,
      },
    });
  }

  if (input.globalWidgets !== undefined) {
    const savedLayout = await saveGlobalDashboardLayout(user, parseWidgets(input.globalWidgets));
    if (!savedLayout.ok) {
      return { ok: false, code: "FORBIDDEN" };
    }
  }

  if (input.mandatoryModalCountdownSeconds !== undefined || input.mandatoryReminderMinutes !== undefined) {
    const updatedMandatory = await updateMandatoryNewsSettings(user, {
      mandatoryModalCountdownSeconds: input.mandatoryModalCountdownSeconds,
      mandatoryReminderMinutes: input.mandatoryReminderMinutes,
    });
    if (!updatedMandatory.ok) {
      return {
        ok: false,
        code: updatedMandatory.code,
        field: updatedMandatory.field,
      };
    }
  }

  return { ok: true, data: await getAdminHomeSettings() };
}
