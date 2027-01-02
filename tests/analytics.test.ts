import "dotenv/config";
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { MODULE_KEYS } from "@/lib/module-keys";
import { buildSidebarNav, flattenNavItems } from "@/lib/navigation";
import { TEST_USERS } from "@/lib/test-fixtures";
import { POST as postAnalyticsEventRoute } from "@/app/api/v1/analytics/event/route";
import { GET as getAdminAnalyticsRoute } from "@/app/api/v1/admin/analytics/route";
import { GET as exportAdminAnalyticsRoute } from "@/app/api/v1/admin/analytics/export/route";
import {
  clampDurationSeconds,
  normalizeInternalPath,
  sanitizeAnalyticsLabel,
} from "@/features/analytics/analytics-sanitize";
import { purgeExpiredAnalyticsEvents } from "@/features/analytics/analytics-retention";
import { resetAnalyticsRateLimitMemory } from "@/features/analytics/analytics-rate-limit";
import type { AnalyticsReport } from "@/features/analytics/analytics-service";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

async function requireIdentity(email: string): Promise<CurrentUser> {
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
    groups: user.groups
      .filter((membership) => membership.group.isActive)
      .map((membership) => ({
        category: membership.group.category,
        code: membership.group.code,
        isActive: membership.group.isActive,
      })),
    editorPermissions: user.editorPermissions,
  };
}

const createdEventIds: string[] = [];
const createdUserIds: string[] = [];

afterEach(() => {
  authState.user = null;
  resetAnalyticsRateLimitMemory();
});

afterAll(async () => {
  if (createdEventIds.length > 0) {
    await prisma.analyticsEvent.deleteMany({
      where: { id: { in: createdEventIds } },
    });
  }
  if (createdUserIds.length > 0) {
    await prisma.analyticsEvent.deleteMany({
      where: { userId: { in: createdUserIds } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: createdUserIds } },
    });
  }
});

describe("Odebrání Importu obsahu a nová navigace Statistik", () => {
  it("routy /sprava/import a /api/v1/admin/import už neexistují a v navigaci není Import obsahu", () => {
    expect(existsSync(path.resolve(process.cwd(), "src/app/(portal)/sprava/import"))).toBe(false);
    expect(existsSync(path.resolve(process.cwd(), "src/app/api/v1/admin/import"))).toBe(false);
    expect(existsSync(path.resolve(process.cwd(), "src/features/import"))).toBe(false);

    const adminNav = buildSidebarNav(TEST_USERS.T5, MODULE_KEYS);
    const flatAdmin = flattenNavItems(adminNav);
    expect(flatAdmin.some((item) => item.href === "/sprava/import")).toBe(false);
    expect(flatAdmin.some((item) => item.label === "Import obsahu")).toBe(false);

    const management = adminNav.find((item) => item.id === "management")?.children ?? [];
    expect(management.at(-1)?.href).toBe("/sprava/statistiky");
    expect(management.at(-1)?.label).toBe("Statistiky");

    expect(flattenNavItems(buildSidebarNav(TEST_USERS.T1, MODULE_KEYS)).some((i) => i.href === "/sprava/statistiky")).toBe(false);
    expect(flattenNavItems(buildSidebarNav(TEST_USERS.T4, MODULE_KEYS)).some((i) => i.href === "/sprava/statistiky")).toBe(false);
  });
});

describe("Sanitizace a validace analytických událostí", () => {
  it("normalizuje interní cesty a odmítne externí či nevalidní cesty", () => {
    expect(normalizeInternalPath("/stranky/nase-kancelare?token=secret#sekce")).toBe(
      "/stranky/nase-kancelare",
    );
    expect(normalizeInternalPath("/aktuality///novinka/")).toBe("/aktuality/novinka");
    expect(normalizeInternalPath("/")).toBe("/");
    expect(normalizeInternalPath("https://evil.example/phish")).toBeNull();
    expect(normalizeInternalPath("//evil.example/phish")).toBeNull();
    expect(normalizeInternalPath("javascript:alert(1)")).toBeNull();
    expect(normalizeInternalPath("/stranky/../tajne")).toBeNull();
  });

  it("ořeže durationSeconds na 0–3600 a vyčistí PII z targetLabel", () => {
    expect(clampDurationSeconds(-50)).toBe(0);
    expect(clampDurationSeconds(42.4)).toBe(42);
    expect(clampDurationSeconds(99999)).toBe(3600);

    const cleaned = sanitizeAnalyticsLabel(
      "Kontakt jan.novak@firma.cz +420 602 123 456 900101/0011 směrnice",
      { lowercase: true },
    );
    expect(cleaned).not.toBeNull();
    expect(cleaned).toContain("kontakt");
    expect(cleaned).toContain("směrnice");
    expect(cleaned).not.toContain("jan.novak@firma.cz");
    expect(cleaned).not.toContain("602");
    expect(cleaned).not.toContain("900101");
  });
});

describe("POST /api/v1/analytics/event", () => {
  it("vrátí 401 bez přihlášení", async () => {
    authState.user = null;
    const res = await postAnalyticsEventRoute(
      new Request("http://localhost:3001/api/v1/analytics/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType: "PAGE_VIEW", path: "/aktuality" }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("odmítne nevalidní externí cestu (422)", async () => {
    authState.user = await requireIdentity("t1@intraweb.local");
    const res = await postAnalyticsEventRoute(
      new Request("http://localhost:3001/api/v1/analytics/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "PAGE_VIEW",
          path: "https://external.example/steal",
        }),
      }),
    );
    expect(res.status).toBe(422);
  });

  it("ořeže durationSeconds na 0–3600 a odstraní PII z targetLabel u SEARCH", async () => {
    authState.user = await requireIdentity("t1@intraweb.local");

    const leaveHigh = await postAnalyticsEventRoute(
      new Request("http://localhost:3001/api/v1/analytics/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "PAGE_LEAVE",
          sessionId: "test-sess-clamp-1",
          path: "/aktuality?secret=123",
          durationSeconds: 99999,
          deviceType: "desktop",
        }),
      }),
    );
    expect(leaveHigh.status).toBe(201);
    expect(leaveHigh.headers.get("cache-control")).toBe("private, no-store");
    const highBody = (await leaveHigh.json()) as {
      data: { recorded: boolean; event: { id: string; durationSeconds: number; path: string } };
    };
    createdEventIds.push(highBody.data.event.id);
    expect(highBody.data.event.durationSeconds).toBe(3600);
    expect(highBody.data.event.path).toBe("/aktuality");

    const leaveNeg = await postAnalyticsEventRoute(
      new Request("http://localhost:3001/api/v1/analytics/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "PAGE_LEAVE",
          sessionId: "test-sess-clamp-1",
          path: "/aktuality",
          durationSeconds: -15,
          deviceType: "desktop",
        }),
      }),
    );
    expect(leaveNeg.status).toBe(201);
    const negBody = (await leaveNeg.json()) as {
      data: { event: { id: string; durationSeconds: number } };
    };
    createdEventIds.push(negBody.data.event.id);
    expect(negBody.data.event.durationSeconds).toBe(0);

    const searchRes = await postAnalyticsEventRoute(
      new Request("http://localhost:3001/api/v1/analytics/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "SEARCH",
          sessionId: "test-sess-clamp-1",
          path: "/vyhledavani",
          targetLabel: "Benefity jan.novak@firma.cz +420 777 888 999 900101/0011",
          resultCount: 0,
        }),
      }),
    );
    expect(searchRes.status).toBe(201);
    const searchBody = (await searchRes.json()) as {
      data: { event: { id: string; targetLabel: string } };
    };
    createdEventIds.push(searchBody.data.event.id);
    expect(searchBody.data.event.targetLabel).toContain("benefity");
    expect(searchBody.data.event.targetLabel).not.toContain("jan.novak@firma.cz");
    expect(searchBody.data.event.targetLabel).not.toContain("777");
    expect(searchBody.data.event.targetLabel).not.toContain("900101");

    // Samotné /sprava/statistiky se nezapisují
    const excludedRes = await postAnalyticsEventRoute(
      new Request("http://localhost:3001/api/v1/analytics/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "PAGE_VIEW",
          sessionId: "test-sess-clamp-1",
          path: "/sprava/statistiky",
        }),
      }),
    );
    expect(excludedRes.status).toBe(200);
    const excludedBody = (await excludedRes.json()) as { data: { recorded: boolean } };
    expect(excludedBody.data.recorded).toBe(false);
  });
});

describe("GET /api/v1/admin/analytics a /export (RBAC, agregace, práh soukromí >= 3)", () => {
  it("odmítne nepřihlášené (401), USER (403) a EDITOR (403)", async () => {
    authState.user = null;
    expect((await getAdminAnalyticsRoute(new Request("http://localhost:3001/api/v1/admin/analytics"))).status).toBe(401);
    expect((await exportAdminAnalyticsRoute(new Request("http://localhost:3001/api/v1/admin/analytics/export"))).status).toBe(401);

    authState.user = await requireIdentity("t1@intraweb.local");
    expect((await getAdminAnalyticsRoute(new Request("http://localhost:3001/api/v1/admin/analytics"))).status).toBe(403);
    expect((await exportAdminAnalyticsRoute(new Request("http://localhost:3001/api/v1/admin/analytics/export"))).status).toBe(403);

    authState.user = await requireIdentity("t4@intraweb.local");
    expect((await getAdminAnalyticsRoute(new Request("http://localhost:3001/api/v1/admin/analytics"))).status).toBe(403);
    expect((await exportAdminAnalyticsRoute(new Request("http://localhost:3001/api/v1/admin/analytics/export"))).status).toBe(403);
  });

  it("ADMIN získá přesné agregace, přechody odkud → kam, vyhledávání s 0 výsledky, práh >= 3 pro divize/lokace a validní CSV export", async () => {
    const t2 = await requireIdentity("t2@intraweb.local"); // EPA + OSTRAVA_SKELET (jen 1 uživatel -> musí být skryto!)
    const admin = await requireIdentity("t5@intraweb.local");

    // Vytvoříme 3 dočasné uživatele ve skupině DID + ZLIN_ZA_DVOREM, aby přesáhli práh >= 3
    const [didGroup, zlinGroup] = await Promise.all([
      prisma.groupDefinition.findFirstOrThrow({ where: { category: "division", code: "DID" } }),
      prisma.groupDefinition.findFirstOrThrow({ where: { category: "location", code: "ZLIN_ZA_DVOREM" } }),
    ]);

    const suffix = Date.now().toString(36);
    const tempUsers = await Promise.all(
      [1, 2, 3].map((idx) =>
        prisma.user.create({
          data: {
            email: `analytics-test-${suffix}-${idx}@intraweb.local`,
            name: `Test Analytika ${idx}`,
            role: "USER",
            isActive: true,
            groups: {
              create: [{ groupId: didGroup.id }, { groupId: zlinGroup.id }],
            },
          },
          select: { id: true },
        }),
      ),
    );
    for (const u of tempUsers) {
      createdUserIds.push(u.id);
    }

    const now = new Date();
    const t = (offsetMs: number) => new Date(now.getTime() - offsetMs);

    const seeded = await Promise.all([
      // Relace 1 (u1): / -> /stranky/test-tok-a, doba 120 s
      prisma.analyticsEvent.create({
        data: {
          eventType: "PAGE_VIEW",
          sessionHash: `s1-${suffix}`,
          userId: tempUsers[0]!.id,
          path: "/",
          deviceType: "desktop",
          createdAt: t(60_000),
        },
      }),
      prisma.analyticsEvent.create({
        data: {
          eventType: "PAGE_VIEW",
          sessionHash: `s1-${suffix}`,
          userId: tempUsers[0]!.id,
          path: "/stranky/test-tok-a",
          referrerPath: "/",
          deviceType: "desktop",
          createdAt: t(40_000),
        },
      }),
      prisma.analyticsEvent.create({
        data: {
          eventType: "PAGE_LEAVE",
          sessionHash: `s1-${suffix}`,
          userId: tempUsers[0]!.id,
          path: "/stranky/test-tok-a",
          durationSeconds: 120,
          deviceType: "desktop",
          createdAt: t(30_000),
        },
      }),
      // Relace 2 (u2): / -> /stranky/test-tok-a, doba 60 s + vyhledávání bez výsledku
      prisma.analyticsEvent.create({
        data: {
          eventType: "PAGE_VIEW",
          sessionHash: `s2-${suffix}`,
          userId: tempUsers[1]!.id,
          path: "/",
          deviceType: "mobile",
          createdAt: t(50_000),
        },
      }),
      prisma.analyticsEvent.create({
        data: {
          eventType: "PAGE_VIEW",
          sessionHash: `s2-${suffix}`,
          userId: tempUsers[1]!.id,
          path: "/stranky/test-tok-a",
          referrerPath: "/",
          deviceType: "mobile",
          createdAt: t(35_000),
        },
      }),
      prisma.analyticsEvent.create({
        data: {
          eventType: "PAGE_LEAVE",
          sessionHash: `s2-${suffix}`,
          userId: tempUsers[1]!.id,
          path: "/stranky/test-tok-a",
          durationSeconds: 60,
          deviceType: "mobile",
          createdAt: t(25_000),
        },
      }),
      prisma.analyticsEvent.create({
        data: {
          eventType: "SEARCH",
          sessionHash: `s2-${suffix}`,
          userId: tempUsers[1]!.id,
          path: "/vyhledavani",
          targetLabel: `neexistujici-vyraz-${suffix}`,
          targetType: "SEARCH",
          resultCount: 0,
          deviceType: "mobile",
          createdAt: t(20_000),
        },
      }),
      // Relace 3 (u3): /aktuality (single-page relace -> bounce)
      prisma.analyticsEvent.create({
        data: {
          eventType: "PAGE_VIEW",
          sessionHash: `s3-${suffix}`,
          userId: tempUsers[2]!.id,
          path: "/aktuality",
          deviceType: "desktop",
          createdAt: t(15_000),
        },
      }),
      // Relace 4 (T2 - jediný aktivní uživatel v EPA / OSTRAVA_SKELET -> musí být skrytý!)
      prisma.analyticsEvent.create({
        data: {
          eventType: "PAGE_VIEW",
          sessionHash: `s4-${suffix}`,
          userId: t2.id,
          path: "/dokumenty",
          deviceType: "desktop",
          createdAt: t(10_000),
        },
      }),
    ]);
    for (const ev of seeded) {
      createdEventIds.push(ev.id);
    }

    authState.user = admin;
    const res = await getAdminAnalyticsRoute(
      new Request("http://localhost:3001/api/v1/admin/analytics?range=7d&device=all"),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("private, no-store");

    const json = (await res.json()) as { data: AnalyticsReport };
    const report = json.data;

    expect(report.summary.uniqueUsers).toBeGreaterThanOrEqual(4);
    expect(report.summary.uniqueSessions).toBeGreaterThanOrEqual(4);
    expect(report.summary.totalPageViews).toBeGreaterThanOrEqual(6);

    const tokPage = report.topPages.find((p) => p.path === "/stranky/test-tok-a");
    expect(tokPage).toBeDefined();
    expect(tokPage?.views).toBe(2);
    expect(tokPage?.uniqueUsers).toBe(2);
    expect(tokPage?.avgDurationSeconds).toBe(90);

    const transition = report.transitions.find(
      (tr) => tr.fromPath === "/" && tr.toPath === "/stranky/test-tok-a",
    );
    expect(transition?.count).toBe(2);

    const zeroSearch = report.zeroResultSearches.find(
      (item) => item.query === `neexistujici-vyraz-${suffix}`,
    );
    expect(zeroSearch?.count).toBe(1);

    // Práh soukromí >= 3: DID a ZLIN_ZA_DVOREM jsou viditelné, EPA a OSTRAVA_SKELET (1 uživatel) musí být skryté!
    expect(report.toolsAndTeams.privacyThreshold).toBe(3);
    expect(report.toolsAndTeams.divisions.some((d) => d.code === "DID" && d.activeUsers >= 3)).toBe(true);
    expect(report.toolsAndTeams.locations.some((l) => l.code === "ZLIN_ZA_DVOREM" && l.activeUsers >= 3)).toBe(true);
    expect(report.toolsAndTeams.divisions.some((d) => d.code === "EPA")).toBe(false);
    expect(report.toolsAndTeams.locations.some((l) => l.code === "OSTRAVA_SKELET")).toBe(false);
    expect(report.toolsAndTeams.hiddenDivisionsCount).toBeGreaterThanOrEqual(1);
    expect(report.toolsAndTeams.hiddenLocationsCount).toBeGreaterThanOrEqual(1);

    // CSV export
    const csvRes = await exportAdminAnalyticsRoute(
      new Request("http://localhost:3001/api/v1/admin/analytics/export?range=7d&device=all"),
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(csvRes.headers.get("cache-control")).toBe("private, no-store");
    expect(csvRes.headers.get("content-disposition")).toContain("attachment;");

    const csvBytes = new Uint8Array(await csvRes.arrayBuffer());
    expect(csvBytes[0]).toBe(0xef);
    expect(csvBytes[1]).toBe(0xbb);
    expect(csvBytes[2]).toBe(0xbf);
    const csvText = new TextDecoder("utf-8", { ignoreBOM: true }).decode(csvBytes);
    expect(csvText.startsWith("\uFEFF")).toBe(true);
    expect(csvText).toContain(";");
    expect(csvText).toContain(`neexistujici-vyraz-${suffix}`);
    expect(csvText).not.toContain("EPA");
    expect(csvText).not.toContain("OSTRAVA_SKELET");
    expect(csvText).not.toContain("t2@intraweb.local");
  });

  it("retenční pomocná funkce smaže pouze události starší než zadaný počet dní", async () => {
    const oldDate = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
    const oldEvent = await prisma.analyticsEvent.create({
      data: {
        eventType: "PAGE_VIEW",
        sessionHash: "retention-old-session",
        path: "/aktuality",
        createdAt: oldDate,
      },
    });
    const freshEvent = await prisma.analyticsEvent.create({
      data: {
        eventType: "PAGE_VIEW",
        sessionHash: "retention-fresh-session",
        path: "/aktuality",
      },
    });
    createdEventIds.push(oldEvent.id, freshEvent.id);

    const purged = await purgeExpiredAnalyticsEvents(365);
    expect(purged.deletedCount).toBeGreaterThanOrEqual(1);

    const [oldStillThere, freshStillThere] = await Promise.all([
      prisma.analyticsEvent.findUnique({ where: { id: oldEvent.id } }),
      prisma.analyticsEvent.findUnique({ where: { id: freshEvent.id } }),
    ]);
    expect(oldStillThere).toBeNull();
    expect(freshStillThere).not.toBeNull();
  });
});
