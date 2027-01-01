import { z } from "zod";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import type { CurrentUser } from "@/lib/current-user";
import { isModuleEnabled, isPagesModuleEnabled } from "@/lib/modules";
import { validateAndAttachMediaIds } from "@/features/media/media-service";
import {
  DEFAULT_HOME_HERO_HEIGHT_PX,
  HERO_HEIGHT_MAX,
  HERO_HEIGHT_MIN,
  HERO_POSITIONS,
  heroMediaIdSchema,
  parseHeroHeightPx,
  parseHeroPosition,
  sanitizeHeroText,
  type HeroPosition,
} from "@/lib/hero-config";
import {
  SECTION_HERO_CATALOG,
  SECTION_HERO_KEYS,
  getSectionHeroMeta,
  type SectionHeroKey,
  type SectionHeroMeta,
  type SectionHeroSettings,
} from "@/lib/section-hero-config";

type StoredSectionHeroEntry = {
  mediaId: string | null;
  heightPx: number;
  position: HeroPosition;
  alt: string | null;
  title: string | null;
  subtitle: string | null;
};

type StoredSectionHeroesMap = Partial<Record<SectionHeroKey, StoredSectionHeroEntry>>;

function rawRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>) };
  }
  return {};
}

export function parseStoredSectionHeroes(raw: unknown): StoredSectionHeroesMap {
  const source = rawRecord(raw);
  const result: StoredSectionHeroesMap = {};
  for (const key of SECTION_HERO_KEYS) {
    const entry = rawRecord(source[key]);
    const mediaId =
      typeof entry.mediaId === "string" && heroMediaIdSchema.safeParse(entry.mediaId).success ? entry.mediaId : null;
    const heightPx =
      parseHeroHeightPx(entry.heightPx, DEFAULT_HOME_HERO_HEIGHT_PX) ?? DEFAULT_HOME_HERO_HEIGHT_PX;
    const position = parseHeroPosition(entry.position, "center");
    const alt = sanitizeHeroText(entry.alt, 240);
    const title = sanitizeHeroText(entry.title, 120);
    const subtitle = sanitizeHeroText(entry.subtitle, 240);
    if (mediaId || alt || title || subtitle || entry.heightPx !== undefined || entry.position !== undefined) {
      result[key] = { mediaId, heightPx, position, alt, title, subtitle };
    }
  }
  return result;
}

export async function isSectionHeroModuleEnabled(meta: SectionHeroMeta): Promise<boolean> {
  if (meta.key === "pages") {
    return isPagesModuleEnabled();
  }
  if (!meta.moduleKey) {
    return true;
  }
  return isModuleEnabled(meta.moduleKey);
}

export async function getSectionHero(sectionKey: SectionHeroKey): Promise<SectionHeroSettings> {
  const meta = getSectionHeroMeta(sectionKey);
  if (sectionKey === "home") {
    const [site, enabled] = await Promise.all([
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
      isSectionHeroModuleEnabled(meta),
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
    return {
      key: meta.key,
      label: meta.label,
      href: meta.href,
      entityId: meta.entityId,
      enabled,
      mediaId: validMediaId,
      url: validMediaId ? `/api/v1/media/${validMediaId}` : null,
      heightPx: parseHeroHeightPx(site?.homeHeroHeightPx, DEFAULT_HOME_HERO_HEIGHT_PX) ?? DEFAULT_HOME_HERO_HEIGHT_PX,
      position: parseHeroPosition(site?.homeHeroPosition, "center"),
      alt: site?.homeHeroAlt ?? null,
      title: site?.homeHeroTitle ?? null,
      subtitle: site?.homeHeroSubtitle ?? null,
    };
  }

  const [site, enabled] = await Promise.all([
    prisma.siteSettings.findUnique({
      where: { id: 1 },
      select: { sectionHeroes: true },
    }),
    isSectionHeroModuleEnabled(meta),
  ]);
  const map = parseStoredSectionHeroes(site?.sectionHeroes);
  const entry = map[sectionKey];

  let validMediaId: string | null = null;
  if (entry?.mediaId) {
    const asset = await prisma.mediaAsset.findFirst({
      where: { id: entry.mediaId, deletedAt: null },
      select: { id: true },
    });
    if (asset) {
      validMediaId = asset.id;
    }
  }

  return {
    key: meta.key,
    label: meta.label,
    href: meta.href,
    entityId: meta.entityId,
    enabled,
    mediaId: validMediaId,
    url: validMediaId ? `/api/v1/media/${validMediaId}` : null,
    heightPx: entry?.heightPx ?? DEFAULT_HOME_HERO_HEIGHT_PX,
    position: entry?.position ?? "center",
    alt: entry?.alt ?? null,
    title: entry?.title ?? null,
    subtitle: entry?.subtitle ?? null,
  };
}

export async function listAdminSectionHeroes(): Promise<SectionHeroSettings[]> {
  const [site, moduleRows, pagesEnabled] = await Promise.all([
    prisma.siteSettings.findUnique({
      where: { id: 1 },
      select: {
        sectionHeroes: true,
        homeHeroMediaId: true,
        homeHeroHeightPx: true,
        homeHeroPosition: true,
        homeHeroAlt: true,
        homeHeroTitle: true,
        homeHeroSubtitle: true,
      },
    }),
    prisma.moduleConfig.findMany({
      select: { moduleKey: true, enabled: true },
    }),
    isPagesModuleEnabled(),
  ]);

  const enabledByModule = new Map(moduleRows.map((row) => [row.moduleKey, row.enabled === true]));
  const map = parseStoredSectionHeroes(site?.sectionHeroes);
  const mediaIds = [
    ...(site?.homeHeroMediaId ? [site.homeHeroMediaId] : []),
    ...SECTION_HERO_KEYS.filter((key) => key !== "home")
      .map((key) => map[key]?.mediaId)
      .filter((id): id is string => typeof id === "string"),
  ];
  const existingAssets =
    mediaIds.length > 0
      ? await prisma.mediaAsset.findMany({
          where: { id: { in: mediaIds }, deletedAt: null },
          select: { id: true },
        })
      : [];
  const validMediaIds = new Set(existingAssets.map((asset) => asset.id));

  return SECTION_HERO_CATALOG.map((meta) => {
    if (meta.key === "home") {
      const validMediaId =
        site?.homeHeroMediaId && validMediaIds.has(site.homeHeroMediaId) ? site.homeHeroMediaId : null;
      return {
        key: meta.key,
        label: meta.label,
        href: meta.href,
        entityId: meta.entityId,
        enabled: enabledByModule.get("dashboard") === true,
        mediaId: validMediaId,
        url: validMediaId ? `/api/v1/media/${validMediaId}` : null,
        heightPx: parseHeroHeightPx(site?.homeHeroHeightPx, DEFAULT_HOME_HERO_HEIGHT_PX) ?? DEFAULT_HOME_HERO_HEIGHT_PX,
        position: parseHeroPosition(site?.homeHeroPosition, "center"),
        alt: site?.homeHeroAlt ?? null,
        title: site?.homeHeroTitle ?? null,
        subtitle: site?.homeHeroSubtitle ?? null,
      };
    }

    const entry = map[meta.key];
    const validMediaId = entry?.mediaId && validMediaIds.has(entry.mediaId) ? entry.mediaId : null;
    const enabled =
      meta.key === "pages"
        ? pagesEnabled
        : meta.moduleKey
          ? enabledByModule.get(meta.moduleKey) === true
          : true;

    return {
      key: meta.key,
      label: meta.label,
      href: meta.href,
      entityId: meta.entityId,
      enabled,
      mediaId: validMediaId,
      url: validMediaId ? `/api/v1/media/${validMediaId}` : null,
      heightPx: entry?.heightPx ?? DEFAULT_HOME_HERO_HEIGHT_PX,
      position: entry?.position ?? "center",
      alt: entry?.alt ?? null,
      title: entry?.title ?? null,
      subtitle: entry?.subtitle ?? null,
    };
  });
}

export const adminSectionHeroPatchSchema = z.object({
  sectionKey: z.enum(SECTION_HERO_KEYS as [SectionHeroKey, ...SectionHeroKey[]]),
  mediaId: z.union([heroMediaIdSchema, z.null()]).optional(),
  heightPx: z.number().int().min(HERO_HEIGHT_MIN).max(HERO_HEIGHT_MAX).optional(),
  position: z.enum(HERO_POSITIONS).optional(),
  alt: z.string().max(240).nullable().optional(),
  title: z.string().max(120).nullable().optional(),
  subtitle: z.string().max(240).nullable().optional(),
});

export async function updateAdminSectionHero(
  user: CurrentUser,
  rawInput: unknown,
): Promise<
  | { ok: true; data: SectionHeroSettings }
  | { ok: false; code: "FORBIDDEN" | "VALIDATION_ERROR"; field?: string; message?: string }
> {
  if (user.role !== "ADMIN") {
    return { ok: false, code: "FORBIDDEN" };
  }
  const parsed = adminSectionHeroPatchSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const field = firstIssue?.path.map(String).join(".") || "sectionHero";
    let message = "Zadané nastavení hero banneru sekce není platné.";
    if (field === "sectionKey") {
      message = "Vybraná sekce hlavního menu neexistuje.";
    } else if (field === "heightPx") {
      message = `Výška hero banneru musí být celé číslo od ${HERO_HEIGHT_MIN} do ${HERO_HEIGHT_MAX} px.`;
    } else if (field === "position") {
      message = "Pozice výřezu musí být top, center nebo bottom.";
    } else if (field === "mediaId") {
      message = "Vybraný obrázek hero banneru nebyl nalezen.";
    }
    return { ok: false, code: "VALIDATION_ERROR", field, message };
  }

  const input = parsed.data;
  const meta = getSectionHeroMeta(input.sectionKey);

  if (input.mediaId !== undefined && input.mediaId !== null) {
    const attach = await validateAndAttachMediaIds({
      user,
      entityType: "DASHBOARD_WIDGET",
      entityId: meta.entityId,
      mediaIds: [input.mediaId],
      expectedKind: "IMAGE",
    });
    if (!attach.ok) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        field: "mediaId",
        message: "Vybraný obrázek hero banneru nebyl nalezen nebo k němu nemáte oprávnění.",
      };
    }
  }

  if (input.sectionKey === "home") {
    const site = await prisma.siteSettings.findUnique({
      where: { id: 1 },
      select: {
        homeHeroMediaId: true,
        homeHeroHeightPx: true,
        homeHeroPosition: true,
        homeHeroAlt: true,
        homeHeroTitle: true,
        homeHeroSubtitle: true,
      },
    });
    const nextMediaId = input.mediaId !== undefined ? input.mediaId : (site?.homeHeroMediaId ?? null);
    const nextHeightPx =
      input.heightPx !== undefined
        ? input.heightPx
        : (parseHeroHeightPx(site?.homeHeroHeightPx, DEFAULT_HOME_HERO_HEIGHT_PX) ?? DEFAULT_HOME_HERO_HEIGHT_PX);
    const nextPosition =
      input.position !== undefined ? input.position : parseHeroPosition(site?.homeHeroPosition, "center");
    const nextAlt = input.alt !== undefined ? sanitizeHeroText(input.alt, 240) : (site?.homeHeroAlt ?? null);
    const nextTitle = input.title !== undefined ? sanitizeHeroText(input.title, 120) : (site?.homeHeroTitle ?? null);
    const nextSubtitle =
      input.subtitle !== undefined ? sanitizeHeroText(input.subtitle, 240) : (site?.homeHeroSubtitle ?? null);

    await prisma.siteSettings.update({
      where: { id: 1 },
      data: {
        homeHeroMediaId: nextMediaId,
        homeHeroHeightPx: nextHeightPx,
        homeHeroPosition: nextPosition,
        homeHeroAlt: nextMediaId === null ? null : nextAlt,
        homeHeroTitle: nextMediaId === null ? null : nextTitle,
        homeHeroSubtitle: nextMediaId === null ? null : nextSubtitle,
        updatedBy: { connect: { id: user.id } },
      },
    });
    return { ok: true, data: await getSectionHero("home") };
  }

  const site = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: { sectionHeroes: true },
  });
  const currentMap = parseStoredSectionHeroes(site?.sectionHeroes);
  const previous = currentMap[input.sectionKey];

  const nextMediaId = input.mediaId !== undefined ? input.mediaId : (previous?.mediaId ?? null);
  const nextHeightPx =
    input.heightPx !== undefined ? input.heightPx : (previous?.heightPx ?? DEFAULT_HOME_HERO_HEIGHT_PX);
  const nextPosition = input.position !== undefined ? input.position : (previous?.position ?? "center");
  const nextAlt = input.alt !== undefined ? sanitizeHeroText(input.alt, 240) : (previous?.alt ?? null);
  const nextTitle = input.title !== undefined ? sanitizeHeroText(input.title, 120) : (previous?.title ?? null);
  const nextSubtitle =
    input.subtitle !== undefined ? sanitizeHeroText(input.subtitle, 240) : (previous?.subtitle ?? null);

  const nextMap: StoredSectionHeroesMap = { ...currentMap };
  if (nextMediaId === null) {
    delete nextMap[input.sectionKey];
  } else {
    nextMap[input.sectionKey] = {
      mediaId: nextMediaId,
      heightPx: nextHeightPx,
      position: nextPosition,
      alt: nextAlt,
      title: nextTitle,
      subtitle: nextSubtitle,
    };
  }

  await prisma.siteSettings.update({
    where: { id: 1 },
    data: {
      sectionHeroes: nextMap as Prisma.InputJsonValue,
      updatedBy: { connect: { id: user.id } },
    },
  });

  return { ok: true, data: await getSectionHero(input.sectionKey) };
}
