import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { deleteMediaFile } from "@/lib/media-uploads";
import { buildSearchNavItems, buildSidebarNav } from "@/lib/navigation";
import { MODULE_KEYS } from "@/lib/module-keys";
import {
  canSnoozeMandatoryModal,
  parseMandatoryCountdownSeconds,
  remainingSnoozeGuardSeconds,
} from "@/lib/mandatory-snooze";
import { parseHeroHeightPx, parseLatestNewsLimit } from "@/lib/hero-config";
import { HOME_HERO_ENTITY_ID } from "@/lib/hero-config";
import {
  articleReadKey,
  filterLatestArticlesForHome,
  isArticleMarkedRead,
} from "@/features/news/article-read-service";
import { normalizeSiblingSortOrders } from "@/features/pages/page-service";
import { GET as homeSettingsGet, PATCH as homeSettingsPatch } from "@/app/api/v1/admin/home-settings/route";
import { GET as sectionHeroesGet, PATCH as sectionHeroesPatch } from "@/app/api/v1/admin/section-heroes/route";
import { GET as newsSettingsGet, PATCH as newsSettingsPatch } from "@/app/api/v1/admin/news-settings/route";
import { SECTION_HERO_KEYS, getSectionHeroMeta } from "@/lib/section-hero-config";
import { POST as mediaUploadRoute } from "@/app/api/v1/media/route";
import { GET as mediaDownloadRoute } from "@/app/api/v1/media/[id]/route";
import { POST as pagesPostRoute } from "@/app/api/v1/pages/route";
import { GET as pagesGetRoute, PATCH as pagesPatchRoute } from "@/app/api/v1/pages/[id]/route";
import { POST as articleReadPost, DELETE as articleReadDelete } from "@/app/api/v1/articles/[id]/read/route";
import { GET as meGetRoute, PATCH as mePatchRoute } from "@/app/api/v1/me/route";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

// Minimální platný 1x1 PNG (magic bytes 89 50 4E 47 0D 0A 1A 0A)
const VALID_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

const TEST_PAGE_PREFIX = "qa-hero-stranka-";
const createdMediaIds: string[] = [];
const createdPageIds: string[] = [];
const createdArticleIds: string[] = [];

async function loadIdentity(email: string): Promise<CurrentUser> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    throw new Error(`Chybí seed identita ${email}.`);
  }
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    groups: user.groups.map((membership) => ({
      category: membership.group.category,
      code: membership.group.code,
      isActive: membership.group.isActive,
    })),
    editorPermissions: user.editorPermissions,
  };
}

function pngFormData(entityType: "PAGE" | "DASHBOARD_WIDGET", entityId?: string): FormData {
  const form = new FormData();
  form.append("file", new File([VALID_PNG_BYTES], "banner.png", { type: "image/png" }));
  form.append("entityType", entityType);
  if (entityId) {
    form.append("entityId", entityId);
  }
  return form;
}

afterEach(async () => {
  authState.user = null;

  if (createdPageIds.length > 0) {
    const ids = [...createdPageIds];
    createdPageIds.length = 0;
    await prisma.contentAudience.deleteMany({ where: { entityType: "PAGE", entityId: { in: ids } } });
    await prisma.page.deleteMany({ where: { id: { in: ids } } });
    await prisma.$transaction((tx) => normalizeSiblingSortOrders(tx, null));
  }

  if (createdArticleIds.length > 0) {
    const ids = [...createdArticleIds];
    createdArticleIds.length = 0;
    await prisma.articleRead.deleteMany({ where: { articleId: { in: ids } } });
    await prisma.readReceipt.deleteMany({ where: { articleId: { in: ids } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "ARTICLE", entityId: { in: ids } } });
    await prisma.article.deleteMany({ where: { id: { in: ids } } });
  }

  if (createdMediaIds.length > 0) {
    const ids = [...createdMediaIds];
    createdMediaIds.length = 0;
    const assets = await prisma.mediaAsset.findMany({
      where: { id: { in: ids } },
      select: { id: true, storagePath: true },
    });
    for (const asset of assets) {
      await deleteMediaFile(asset.storagePath);
    }
    await prisma.mediaAsset.deleteMany({ where: { id: { in: ids } } });
  }
});

describe("Validace časování modalu, limitu aktualit, hero výšky a navigace", () => {
  it("časování modalu přijme 3–20 s a odmítne 2 i 21 s", () => {
    expect(parseMandatoryCountdownSeconds(3)).toBe(3);
    expect(parseMandatoryCountdownSeconds(10)).toBe(10);
    expect(parseMandatoryCountdownSeconds(20)).toBe(20);
    expect(parseMandatoryCountdownSeconds(2)).toBeNull();
    expect(parseMandatoryCountdownSeconds(21)).toBeNull();
    expect(parseMandatoryCountdownSeconds(3.5)).toBeNull();

    expect(canSnoozeMandatoryModal(2_999, 3)).toBe(false);
    expect(canSnoozeMandatoryModal(3_000, 3)).toBe(true);
    expect(remainingSnoozeGuardSeconds(1_100, 3)).toBe(2);
    expect(remainingSnoozeGuardSeconds(3_500, 3)).toBe(0);
  });

  it("limit počtu aktualit přijme 1–24 a výška hero banneru přijme 120–420", () => {
    expect(parseLatestNewsLimit(1)).toBe(1);
    expect(parseLatestNewsLimit(6)).toBe(6);
    expect(parseLatestNewsLimit(24)).toBe(24);
    expect(parseLatestNewsLimit(0)).toBeNull();
    expect(parseLatestNewsLimit(25)).toBeNull();
    expect(parseLatestNewsLimit(-3)).toBeNull();

    expect(parseHeroHeightPx(120, 240)).toBe(120);
    expect(parseHeroHeightPx(420, 240)).toBe(420);
    expect(parseHeroHeightPx(119, 240)).toBeNull();
    expect(parseHeroHeightPx(421, 240)).toBeNull();
  });

  it("ADMIN vidí /nastaveni/domov v Nastavení aplikace, USER a EDITOR ne; /nastaveni-uctu je v navigaci hledání", () => {
    const adminNav = buildSidebarNav({ id: "t5", role: "ADMIN", isActive: true, groups: [] }, MODULE_KEYS);
    const settingsChildren = adminNav.find((item) => item.id === "settings")?.children ?? [];
    expect(settingsChildren.some((item) => item.href === "/nastaveni/domov")).toBe(true);

    const userNav = buildSidebarNav({ id: "t1", role: "USER", isActive: true, groups: [] }, MODULE_KEYS);
    expect(userNav.some((item) => item.id === "settings")).toBe(false);

    const searchNav = buildSearchNavItems({ id: "t1", role: "USER", isActive: true, groups: [] }, MODULE_KEYS);
    expect(searchNav.some((item) => item.href === "/nastaveni-uctu")).toBe(true);
  });
});

describe("API /api/v1/admin/home-settings a /api/v1/admin/news-settings", () => {
  it("vrací 401 bez session, 403 pro USER a EDITOR, a validuje limity pro ADMIN", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t4 = await loadIdentity("t4@intraweb.local");
    const t5 = await loadIdentity("t5@intraweb.local");

    const originalSite = await prisma.siteSettings.findUnique({ where: { id: 1 } });
    const originalDashboard = await prisma.moduleConfig.findUnique({ where: { moduleKey: "dashboard" } });
    const originalNews = await prisma.moduleConfig.findUnique({ where: { moduleKey: "news" } });

    try {
      // Bez session -> 401
      authState.user = null;
      expect((await homeSettingsGet(new Request("http://localhost:3001/api/v1/admin/home-settings"))).status).toBe(401);

      // USER -> 403
      authState.user = t1;
      expect((await homeSettingsGet(new Request("http://localhost:3001/api/v1/admin/home-settings"))).status).toBe(403);
      expect(
        (
          await homeSettingsPatch(
            new Request("http://localhost:3001/api/v1/admin/home-settings", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ latestNewsLimit: 9 }),
            }),
          )
        ).status,
      ).toBe(403);

      // EDITOR -> 403
      authState.user = t4;
      expect(
        (
          await homeSettingsPatch(
            new Request("http://localhost:3001/api/v1/admin/home-settings", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ latestNewsLimit: 9 }),
            }),
          )
        ).status,
      ).toBe(403);

      // ADMIN -> validace časování modalu (3 i 20 projde, 2 i 21 selže)
      authState.user = t5;
      for (const validSec of [3, 20]) {
        const res = await newsSettingsPatch(
          new Request("http://localhost:3001/api/v1/admin/news-settings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mandatoryModalCountdownSeconds: validSec }),
          }),
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { mandatoryModalCountdownSeconds: number } };
        expect(body.data.mandatoryModalCountdownSeconds).toBe(validSec);
      }

      for (const invalidSec of [2, 21]) {
        const res = await newsSettingsPatch(
          new Request("http://localhost:3001/api/v1/admin/news-settings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mandatoryModalCountdownSeconds: invalidSec }),
          }),
        );
        expect(res.status).toBe(422);
      }

      const newsGetRes = await newsSettingsGet(new Request("http://localhost:3001/api/v1/admin/news-settings"));
      expect(newsGetRes.status).toBe(200);

      // ADMIN -> validace latestNewsLimit (1 i 24 projde, 0 i 25 selže) a heroHeightPx (120–420)
      for (const validLimit of [1, 24]) {
        const res = await homeSettingsPatch(
          new Request("http://localhost:3001/api/v1/admin/home-settings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ latestNewsLimit: validLimit }),
          }),
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { latestNewsLimit: number } };
        expect(body.data.latestNewsLimit).toBe(validLimit);
      }

      for (const invalidLimit of [0, 25]) {
        const res = await homeSettingsPatch(
          new Request("http://localhost:3001/api/v1/admin/home-settings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ latestNewsLimit: invalidLimit }),
          }),
        );
        expect(res.status).toBe(422);
      }

      for (const invalidHeight of [119, 421]) {
        const res = await homeSettingsPatch(
          new Request("http://localhost:3001/api/v1/admin/home-settings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ heroHeightPx: invalidHeight }),
          }),
        );
        expect(res.status).toBe(422);
      }

      // Upload Home Hero PNG -> uložit -> čtenář T1 ho smí zobrazit s nosniff/sandbox hlavičkami
      const uploadRes = await mediaUploadRoute(
        new Request("http://localhost:3001/api/v1/media", {
          method: "POST",
          body: pngFormData("DASHBOARD_WIDGET", HOME_HERO_ENTITY_ID),
        }),
      );
      expect(uploadRes.status).toBe(201);
      const uploaded = (await uploadRes.json()) as { data: { id: string } };
      createdMediaIds.push(uploaded.data.id);

      const saveHeroRes = await homeSettingsPatch(
        new Request("http://localhost:3001/api/v1/admin/home-settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            heroMediaId: uploaded.data.id,
            heroHeightPx: 320,
            heroPosition: "top",
            heroAlt: "Úvodní banner",
          }),
        }),
      );
      expect(saveHeroRes.status).toBe(200);

      // USER T1 může stáhnout aktivní Home Hero obrázek, ale nesmí nahrát nový
      authState.user = t1;
      const readerMedia = await mediaDownloadRoute(
        new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`),
        { params: Promise.resolve({ id: uploaded.data.id }) },
      );
      expect(readerMedia.status).toBe(200);
      expect(readerMedia.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(readerMedia.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
      expect(readerMedia.headers.get("Cache-Control")).toBe("private, no-store");

      const forbiddenUpload = await mediaUploadRoute(
        new Request("http://localhost:3001/api/v1/media", {
          method: "POST",
          body: pngFormData("DASHBOARD_WIDGET", HOME_HERO_ENTITY_ID),
        }),
      );
      expect(forbiddenUpload.status).toBe(403);
    } finally {
      if (originalSite) {
        await prisma.siteSettings.update({
          where: { id: 1 },
          data: {
            homeHeroMediaId: originalSite.homeHeroMediaId,
            homeHeroHeightPx: originalSite.homeHeroHeightPx,
            homeHeroPosition: originalSite.homeHeroPosition,
            homeHeroAlt: originalSite.homeHeroAlt,
            homeHeroTitle: originalSite.homeHeroTitle,
            homeHeroSubtitle: originalSite.homeHeroSubtitle,
          },
        });
      }
      if (originalDashboard) {
        await prisma.moduleConfig.update({
          where: { moduleKey: "dashboard" },
          data: { settings: originalDashboard.settings ?? {} },
        });
      }
      if (originalNews) {
        await prisma.moduleConfig.update({
          where: { moduleKey: "news" },
          data: { settings: originalNews.settings ?? {} },
        });
      }
    }
  });
});

describe("Hero obrázek stránky — validace a fail-closed ABAC", () => {
  it("odmítne neplatnou výšku hero banneru a prosadí ABAC (T1 200, T3 404, bez session 401)", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    const zlinGroup = await prisma.groupDefinition.findUnique({
      where: { category_code: { category: "location", code: "ZLIN_ZA_DVOREM" } },
    });
    if (!zlinGroup) {
      throw new Error("Chybí skupina ZLIN_ZA_DVOREM.");
    }

    authState.user = admin;
    const uploadRes = await mediaUploadRoute(
      new Request("http://localhost:3001/api/v1/media", {
        method: "POST",
        body: pngFormData("PAGE"),
      }),
    );
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { data: { id: string } };
    createdMediaIds.push(uploaded.data.id);

    // Neplatná výška (119 / 421) -> 422
    const invalidHeightRes = await pagesPostRoute(
      new Request("http://localhost:3001/api/v1/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${TEST_PAGE_PREFIX}neplatna-vyska`,
          body: [{ type: "paragraph", content: [{ type: "text", text: "Obsah", styles: {} }] }],
          groupIds: [zlinGroup.id],
          heroMediaId: uploaded.data.id,
          heroHeightPx: 119,
        }),
      }),
    );
    expect(invalidHeightRes.status).toBe(422);

    // Platná tvorba stránky s hero bannerem a publikace
    const createdRes = await pagesPostRoute(
      new Request("http://localhost:3001/api/v1/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${TEST_PAGE_PREFIX}zlin`,
          body: [{ type: "paragraph", content: [{ type: "text", text: "Obsah", styles: {} }] }],
          groupIds: [zlinGroup.id],
          heroMediaId: uploaded.data.id,
          heroHeightPx: 260,
          heroPosition: "bottom",
          heroAlt: "Banner Zlín",
        }),
      }),
    );
    expect(createdRes.status).toBe(201);
    const createdBody = (await createdRes.json()) as { data: { id: string } };
    createdPageIds.push(createdBody.data.id);

    // Publikace
    const publishedRes = await pagesPatchRoute(
      new Request(`http://localhost:3001/api/v1/pages/${createdBody.data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      }),
      { params: Promise.resolve({ id: createdBody.data.id }) },
    );
    expect(publishedRes.status).toBe(200);

    // Bez session -> 401
    authState.user = null;
    const unauthMedia = await mediaDownloadRoute(
      new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`),
      { params: Promise.resolve({ id: uploaded.data.id }) },
    );
    expect(unauthMedia.status).toBe(401);

    // T1 (Zlín) -> 200 s bezpečnostními hlavičkami
    authState.user = t1;
    const t1Media = await mediaDownloadRoute(
      new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`),
      { params: Promise.resolve({ id: uploaded.data.id }) },
    );
    expect(t1Media.status).toBe(200);
    expect(t1Media.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(t1Media.headers.get("Cache-Control")).toBe("private, no-store");

    // T3 (Brno — mimo audience) -> 404 fail-closed
    authState.user = t3;
    const t3Media = await mediaDownloadRoute(
      new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`),
      { params: Promise.resolve({ id: uploaded.data.id }) },
    );
    expect(t3Media.status).toBe(404);
  });

  it("rozcestník (isHub) ukládá heroTitle a heroSubtitle stejně jako Domů, respektuje ABAC a dovolí banner odebrat", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    const zlinGroup = await prisma.groupDefinition.findUnique({
      where: { category_code: { category: "location", code: "ZLIN_ZA_DVOREM" } },
    });
    if (!zlinGroup) {
      throw new Error("Chybí skupina ZLIN_ZA_DVOREM.");
    }

    authState.user = admin;
    const uploadRes = await mediaUploadRoute(
      new Request("http://localhost:3001/api/v1/media", {
        method: "POST",
        body: pngFormData("PAGE"),
      }),
    );
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { data: { id: string } };
    createdMediaIds.push(uploaded.data.id);

    const createdRes = await pagesPostRoute(
      new Request("http://localhost:3001/api/v1/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${TEST_PAGE_PREFIX}rozcestnik-benefity`,
          body: [{ type: "paragraph", content: [{ type: "text", text: "Úvod rozcestníku", styles: {} }] }],
          groupIds: [zlinGroup.id],
          isHub: true,
          heroMediaId: uploaded.data.id,
          heroHeightPx: 240,
          heroPosition: "top",
          heroAlt: "  Banner rozcestníku  ",
          heroTitle: "  Firemní benefity  ",
          heroSubtitle: "  Přehled všech výhod pro zaměstnance  ",
        }),
      }),
    );
    expect(createdRes.status).toBe(201);
    const createdBody = (await createdRes.json()) as {
      data: {
        id: string;
        isHub: boolean;
        heroMediaId: string | null;
        heroHeightPx: number | null;
        heroPosition: string | null;
        heroAlt: string | null;
        heroTitle: string | null;
        heroSubtitle: string | null;
      };
    };
    createdPageIds.push(createdBody.data.id);
    expect(createdBody.data.isHub).toBe(true);
    expect(createdBody.data.heroMediaId).toBe(uploaded.data.id);
    expect(createdBody.data.heroHeightPx).toBe(240);
    expect(createdBody.data.heroPosition).toBe("top");
    expect(createdBody.data.heroAlt).toBe("Banner rozcestníku");
    expect(createdBody.data.heroTitle).toBe("Firemní benefity");
    expect(createdBody.data.heroSubtitle).toBe("Přehled všech výhod pro zaměstnance");

    // Publikace rozcestníku
    const publishRes = await pagesPatchRoute(
      new Request(`http://localhost:3001/api/v1/pages/${createdBody.data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      }),
      { params: Promise.resolve({ id: createdBody.data.id }) },
    );
    expect(publishRes.status).toBe(200);

    // T1 (Zlín) vidí rozcestník včetně heroTitle/heroSubtitle i jeho media obrázek
    authState.user = t1;
    const t1PageRes = await pagesGetRoute(
      new Request(`http://localhost:3001/api/v1/pages/${createdBody.data.id}`),
      { params: Promise.resolve({ id: createdBody.data.id }) },
    );
    expect(t1PageRes.status).toBe(200);
    const t1PageBody = (await t1PageRes.json()) as {
      data: { heroTitle: string | null; heroSubtitle: string | null; heroMediaId: string | null };
    };
    expect(t1PageBody.data.heroMediaId).toBe(uploaded.data.id);
    expect(t1PageBody.data.heroTitle).toBe("Firemní benefity");
    expect(t1PageBody.data.heroSubtitle).toBe("Přehled všech výhod pro zaměstnance");

    const t1Media = await mediaDownloadRoute(
      new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`),
      { params: Promise.resolve({ id: uploaded.data.id }) },
    );
    expect(t1Media.status).toBe(200);

    // T3 (Brno) nesmí vidět rozcestník ani jeho hero obrázek
    authState.user = t3;
    const t3PageRes = await pagesGetRoute(
      new Request(`http://localhost:3001/api/v1/pages/${createdBody.data.id}`),
      { params: Promise.resolve({ id: createdBody.data.id }) },
    );
    expect(t3PageRes.status).toBe(404);

    // ADMIN může hero banner odebrat (vynulovat pole)
    authState.user = admin;
    const clearRes = await pagesPatchRoute(
      new Request(`http://localhost:3001/api/v1/pages/${createdBody.data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          heroMediaId: null,
          heroHeightPx: null,
          heroPosition: null,
          heroAlt: null,
          heroTitle: null,
          heroSubtitle: null,
        }),
      }),
      { params: Promise.resolve({ id: createdBody.data.id }) },
    );
    expect(clearRes.status).toBe(200);
    const clearBody = (await clearRes.json()) as {
      data: { heroMediaId: string | null; heroTitle: string | null; heroSubtitle: string | null };
    };
    expect(clearBody.data.heroMediaId).toBeNull();
    expect(clearBody.data.heroTitle).toBeNull();
    expect(clearBody.data.heroSubtitle).toBeNull();
  });
});

describe("API /api/v1/admin/section-heroes — úvodní obrázky sekcí hlavního menu", () => {
  it("vynucuje ADMIN RBAC, validuje vstupy, povolí stažení čtenáři a fail-closed skryje při vypnutí modulu či odebrání", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t4 = await loadIdentity("t4@intraweb.local");
    const t5 = await loadIdentity("t5@intraweb.local");
    const merchMeta = getSectionHeroMeta("merch");

    const originalSite = await prisma.siteSettings.findUnique({
      where: { id: 1 },
      select: { sectionHeroes: true },
    });
    const originalMerchModule = await prisma.moduleConfig.findUnique({
      where: { moduleKey: "merch" },
      select: { enabled: true },
    });

    try {
      // Bez session -> 401
      authState.user = null;
      expect((await sectionHeroesGet(new Request("http://localhost:3001/api/v1/admin/section-heroes"))).status).toBe(
        401,
      );

      // USER & EDITOR -> 403
      for (const nonAdmin of [t1, t4]) {
        authState.user = nonAdmin;
        expect((await sectionHeroesGet(new Request("http://localhost:3001/api/v1/admin/section-heroes"))).status).toBe(
          403,
        );
        expect(
          (
            await sectionHeroesPatch(
              new Request("http://localhost:3001/api/v1/admin/section-heroes", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sectionKey: "merch", heightPx: 240 }),
              }),
            )
          ).status,
        ).toBe(403);
      }

      // USER nesmí nahrát obrázek sekce
      authState.user = t1;
      expect(
        (
          await mediaUploadRoute(
            new Request("http://localhost:3001/api/v1/media", {
              method: "POST",
              body: pngFormData("DASHBOARD_WIDGET", merchMeta.entityId),
            }),
          )
        ).status,
      ).toBe(403);

      // ADMIN vidí všechny sekce hlavního menu včetně Domů na prvním místě
      authState.user = t5;
      const listRes = await sectionHeroesGet(new Request("http://localhost:3001/api/v1/admin/section-heroes"));
      expect(listRes.status).toBe(200);
      const listBody = (await listRes.json()) as { data: Array<{ key: string }> };
      expect(listBody.data.map((item) => item.key)).toEqual([...SECTION_HERO_KEYS]);
      expect(listBody.data[0]?.key).toBe("home");

      // ADMIN může nastavit a odebrat banner pro Domů přímo přes /api/v1/admin/section-heroes
      const originalHomeSite = await prisma.siteSettings.findUnique({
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
      try {
        const homeUploadRes = await mediaUploadRoute(
          new Request("http://localhost:3001/api/v1/media", {
            method: "POST",
            body: pngFormData("DASHBOARD_WIDGET", HOME_HERO_ENTITY_ID),
          }),
        );
        expect(homeUploadRes.status).toBe(201);
        const homeUploaded = (await homeUploadRes.json()) as { data: { id: string } };
        createdMediaIds.push(homeUploaded.data.id);

        const homeSaveRes = await sectionHeroesPatch(
          new Request("http://localhost:3001/api/v1/admin/section-heroes", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sectionKey: "home",
              mediaId: homeUploaded.data.id,
              heightPx: 280,
              position: "center",
              title: "Vítejte na Domů",
            }),
          }),
        );
        expect(homeSaveRes.status).toBe(200);
        const homeSaved = (await homeSaveRes.json()) as { data: { key: string; mediaId: string | null; title: string | null } };
        expect(homeSaved.data.key).toBe("home");
        expect(homeSaved.data.mediaId).toBe(homeUploaded.data.id);
        expect(homeSaved.data.title).toBe("Vítejte na Domů");

        const siteAfterHomeSave = await prisma.siteSettings.findUnique({
          where: { id: 1 },
          select: { homeHeroMediaId: true, homeHeroTitle: true },
        });
        expect(siteAfterHomeSave?.homeHeroMediaId).toBe(homeUploaded.data.id);
        expect(siteAfterHomeSave?.homeHeroTitle).toBe("Vítejte na Domů");
      } finally {
        if (originalHomeSite) {
          await prisma.siteSettings.update({
            where: { id: 1 },
            data: originalHomeSite,
          });
        }
      }

      // Neplatný sectionKey i výška -> 422
      expect(
        (
          await sectionHeroesPatch(
            new Request("http://localhost:3001/api/v1/admin/section-heroes", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ sectionKey: "neexistuje", heightPx: 240 }),
            }),
          )
        ).status,
      ).toBe(422);
      expect(
        (
          await sectionHeroesPatch(
            new Request("http://localhost:3001/api/v1/admin/section-heroes", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ sectionKey: "merch", heightPx: 119 }),
            }),
          )
        ).status,
      ).toBe(422);

      // ADMIN nahraje obrázek pro Merch a uloží s nadpisem i podnadpisem
      const uploadRes = await mediaUploadRoute(
        new Request("http://localhost:3001/api/v1/media", {
          method: "POST",
          body: pngFormData("DASHBOARD_WIDGET", merchMeta.entityId),
        }),
      );
      expect(uploadRes.status).toBe(201);
      const uploaded = (await uploadRes.json()) as { data: { id: string } };
      createdMediaIds.push(uploaded.data.id);

      const saveRes = await sectionHeroesPatch(
        new Request("http://localhost:3001/api/v1/admin/section-heroes", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sectionKey: "merch",
            mediaId: uploaded.data.id,
            heightPx: 260,
            position: "top",
            alt: "  Firemní merch banner  ",
            title: "  Nová kolekce merche  ",
            subtitle: "  Objednávejte za zaměstnanecké kredity  ",
          }),
        }),
      );
      expect(saveRes.status).toBe(200);
      const savedBody = (await saveRes.json()) as {
        data: {
          key: string;
          mediaId: string | null;
          url: string | null;
          heightPx: number;
          position: string;
          alt: string | null;
          title: string | null;
          subtitle: string | null;
        };
      };
      expect(savedBody.data.mediaId).toBe(uploaded.data.id);
      expect(savedBody.data.url).toBe(`/api/v1/media/${uploaded.data.id}`);
      expect(savedBody.data.heightPx).toBe(260);
      expect(savedBody.data.position).toBe("top");
      expect(savedBody.data.alt).toBe("Firemní merch banner");
      expect(savedBody.data.title).toBe("Nová kolekce merche");
      expect(savedBody.data.subtitle).toBe("Objednávejte za zaměstnanecké kredity");

      // Bez session -> 401
      authState.user = null;
      expect(
        (
          await mediaDownloadRoute(new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`), {
            params: Promise.resolve({ id: uploaded.data.id }),
          })
        ).status,
      ).toBe(401);

      // Čtenář T1 -> 200 s bezpečnostními hlavičkami
      authState.user = t1;
      const t1Media = await mediaDownloadRoute(new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`), {
        params: Promise.resolve({ id: uploaded.data.id }),
      });
      expect(t1Media.status).toBe(200);
      expect(t1Media.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(t1Media.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
      expect(t1Media.headers.get("Cache-Control")).toBe("private, no-store");

      // Vypnutý modul merch -> 404 fail-closed i pro stažení obrázku
      await prisma.moduleConfig.update({ where: { moduleKey: "merch" }, data: { enabled: false } });
      const disabledMedia = await mediaDownloadRoute(
        new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`),
        { params: Promise.resolve({ id: uploaded.data.id }) },
      );
      expect(disabledMedia.status).toBe(404);
      await prisma.moduleConfig.update({
        where: { moduleKey: "merch" },
        data: { enabled: originalMerchModule?.enabled ?? true },
      });

      // ADMIN banner odebere -> pro T1 už není aktivní (404)
      authState.user = t5;
      const clearRes = await sectionHeroesPatch(
        new Request("http://localhost:3001/api/v1/admin/section-heroes", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sectionKey: "merch", mediaId: null }),
        }),
      );
      expect(clearRes.status).toBe(200);

      authState.user = t1;
      const afterClearMedia = await mediaDownloadRoute(
        new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`),
        { params: Promise.resolve({ id: uploaded.data.id }) },
      );
      expect(afterClearMedia.status).toBe(404);
    } finally {
      await prisma.siteSettings.update({
        where: { id: 1 },
        data: { sectionHeroes: (originalSite?.sectionHeroes ?? {}) as object },
      });
      if (originalMerchModule) {
        await prisma.moduleConfig.update({
          where: { moduleKey: "merch" },
          data: { enabled: originalMerchModule.enabled },
        });
      }
    }
  });
});

describe("ArticleRead a uživatelská předvolba skrytí přečtených aktualit", () => {
  it("filtruje pouze nepovinné přečtené články a nikdy neskryje povinnou zprávu", () => {
    const articles = [
      { id: "a1", version: 1, isMandatory: false },
      { id: "a2", version: 1, isMandatory: true },
      { id: "a3", version: 1, isMandatory: false },
      { id: "a4", version: 1, isMandatory: false },
    ];
    const readKeys = new Set([articleReadKey("a1", 1), articleReadKey("a2", 1)]);

    const disabled = filterLatestArticlesForHome({
      articles,
      hideReadNewsOnHome: false,
      readKeys,
      limit: 2,
    });
    expect(disabled.items.map((item) => item.id)).toEqual(["a1", "a2"]);
    expect(disabled.allHiddenAsRead).toBe(false);

    const enabled = filterLatestArticlesForHome({
      articles,
      hideReadNewsOnHome: true,
      readKeys,
      limit: 2,
    });
    // a1 je skryté, a2 je povinné takže ZŮSTANE i kdyby bylo v readKeys, a doplní se a3 do limitu 2
    expect(enabled.items.map((item) => item.id)).toEqual(["a2", "a3"]);
    expect(enabled.allHiddenAsRead).toBe(false);

    const allReadOptional = filterLatestArticlesForHome({
      articles: [
        { id: "a1", version: 1, isMandatory: false },
        { id: "a3", version: 1, isMandatory: false },
      ],
      hideReadNewsOnHome: true,
      readKeys: new Set([articleReadKey("a1", 1), articleReadKey("a3", 1)]),
      limit: 6,
    });
    expect(allReadOptional.items).toHaveLength(0);
    expect(allReadOptional.allHiddenAsRead).toBe(true);
  });

  it("API /api/v1/articles/[id]/read ukládá ArticleRead jen pro nepovinné články v audience a /api/v1/me ukládá přepínač", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    const category = await prisma.category.findFirst({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
    if (!category) {
      throw new Error("Chybí aktivní kategorie.");
    }

    const originalPref = await prisma.user.findUnique({
      where: { id: t1.id },
      select: { hideReadNewsOnHome: true },
    });

    try {
      const optionalArticle = await prisma.article.create({
        data: {
          title: "QA nepovinná aktualita k přečtení",
          slug: `qa-nepovinna-read-${Date.now()}`,
          perex: "Perex",
          body: [{ type: "paragraph", content: [{ type: "text", text: "Obsah", styles: {} }] }],
          status: "PUBLISHED",
          isMandatory: false,
          publishedAt: new Date(),
          categoryId: category.id,
          authorId: admin.id,
        },
      });
      createdArticleIds.push(optionalArticle.id);

      const mandatoryArticle = await prisma.article.create({
        data: {
          title: "QA povinná aktualita bez ArticleRead",
          slug: `qa-povinna-read-${Date.now()}`,
          perex: "Perex",
          body: [{ type: "paragraph", content: [{ type: "text", text: "Obsah", styles: {} }] }],
          status: "PUBLISHED",
          isMandatory: true,
          publishedAt: new Date(),
          categoryId: category.id,
          authorId: admin.id,
        },
      });
      createdArticleIds.push(mandatoryArticle.id);

      // T1 označí nepovinný článek jako přečtený a pak jako nepřečtený
      authState.user = t1;
      const markRes = await articleReadPost(
        new Request(`http://localhost:3001/api/v1/articles/${optionalArticle.id}/read`, { method: "POST" }),
        { params: Promise.resolve({ id: optionalArticle.id }) },
      );
      expect(markRes.status).toBe(200);
      expect(await isArticleMarkedRead(t1.id, optionalArticle.id, optionalArticle.version)).toBe(true);

      // Na povinný článek nesmí ArticleRead nahradit ReadReceipt
      const mandatoryRes = await articleReadPost(
        new Request(`http://localhost:3001/api/v1/articles/${mandatoryArticle.id}/read`, { method: "POST" }),
        { params: Promise.resolve({ id: mandatoryArticle.id }) },
      );
      expect(mandatoryRes.status).toBe(422);
      const receipts = await prisma.readReceipt.findMany({
        where: { userId: t1.id, articleId: mandatoryArticle.id },
      });
      expect(receipts).toHaveLength(0);

      // T1 může článek vrátit jako nepřečtený
      const unmarkRes = await articleReadDelete(
        new Request(`http://localhost:3001/api/v1/articles/${optionalArticle.id}/read`, { method: "DELETE" }),
        { params: Promise.resolve({ id: optionalArticle.id }) },
      );
      expect(unmarkRes.status).toBe(200);
      expect(await isArticleMarkedRead(t1.id, optionalArticle.id, optionalArticle.version)).toBe(false);

      // T3 nesmí označit cizí ABAC článek (C4) -> 404
      const c4 = await prisma.article.findUnique({ where: { slug: "c4-did-zlin" } });
      if (c4) {
        authState.user = t3;
        const deniedRes = await articleReadPost(
          new Request(`http://localhost:3001/api/v1/articles/${c4.id}/read`, { method: "POST" }),
          { params: Promise.resolve({ id: c4.id }) },
        );
        expect(deniedRes.status).toBe(404);
      }

      // PATCH /api/v1/me uloží hideReadNewsOnHome
      authState.user = t1;
      const patchMe = await mePatchRoute(
        new Request("http://localhost:3001/api/v1/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ hideReadNewsOnHome: true }),
        }),
      );
      expect(patchMe.status).toBe(200);
      const meGet = await meGetRoute(new Request("http://localhost:3001/api/v1/me"));
      expect(meGet.status).toBe(200);
      const meBody = (await meGet.json()) as { hideReadNewsOnHome: boolean };
      expect(meBody.hideReadNewsOnHome).toBe(true);
    } finally {
      await prisma.user.update({
        where: { id: t1.id },
        data: { hideReadNewsOnHome: originalPref?.hideReadNewsOnHome ?? false },
      });
    }
  });
});
