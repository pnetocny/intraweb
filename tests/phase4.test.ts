import "dotenv/config";
import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { mockGiritonAdapter } from "@/lib/adapters/giriton/mock";
import { getGiritonAdapter, loadAttendanceToday, readGiritonLiveConfig } from "@/lib/adapters/giriton";
import { rejectForeignAttendanceQuery } from "@/features/attendance/attendance-service";
import { parseIcsEvents } from "@/lib/adapters/calendar/ics";
import { assertHttpsUrlShape, isBlockedIpAddress } from "@/lib/adapters/ssrf";
import {
  clearSlackMockEvents,
  escapeSlackMrkdwn,
  getSlackMockEvents,
  notifyMandatoryNewsSafe,
  slackAdapter,
} from "@/lib/adapters/slack";
import { assertAdfsEnv, adfsAdapter, mapAdfsGroups } from "@/lib/adapters/adfs";
import { updateArticle } from "@/features/news/article-service";
import type { CurrentUser } from "@/lib/current-user";
import { isDevAuthEnabled } from "@/lib/auth-mode";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) {
      delete process.env[key];
    }
  }
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (key === "NODE_ENV") {
      continue;
    }
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  clearSlackMockEvents();
});

async function loadIdentity(email: string): Promise<CurrentUser | null> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    return null;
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

describe("Giriton mock a fail-safe live", () => {
  it("vrátí deterministická data pro T1, T2 a T3", async () => {
    process.env.GIRITON_MODE = "mock";
    const t1 = await mockGiritonAdapter.getTodayStatus("t1@intraweb.local");
    const t2 = await mockGiritonAdapter.getTodayStatus("t2@intraweb.local");
    const t3 = await mockGiritonAdapter.getTodayStatus("t3@intraweb.local");
    if (t1.status !== "ABSENT") {
      expect(t1.status).toBe("PRESENT");
      expect(t1.arrivedAt).toBe("07:52");
    }
    if (t2.status !== "ABSENT") {
      expect(t2.status).toBe("HOME_OFFICE");
    }
    if (t3.status !== "ABSENT") {
      expect(t3.status).toBe("VACATION");
    }
    expect(t1.source).toBe("mock");
    expect(t2.source).toBe("mock");
    expect(t3.source).toBe("mock");
  });

  it("odmítne cizí userId v query", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t2 = await loadIdentity("t2@intraweb.local");
    if (!t1 || !t2) {
      throw new Error("Seed identit T1/T2 chybí.");
    }
    const denied = rejectForeignAttendanceQuery(t1, new URLSearchParams({ userId: t2.id }));
    expect(denied).toBeInstanceOf(Response);
    expect(denied?.status).toBe(403);
    const allowed = rejectForeignAttendanceQuery(t1, new URLSearchParams({ userId: t1.id }));
    expect(allowed).toBeNull();
  });

  it("live režim bez tajemství selže a nespadne na mock", async () => {
    process.env.GIRITON_MODE = "live";
    process.env.GIRITON_BASE_URL = "https://giriton.example.corp/api";
    process.env.GIRITON_API_TOKEN = "";
    expect(() => readGiritonLiveConfig()).toThrow(/GIRITON_API_TOKEN/);
    expect(() => getGiritonAdapter()).toThrow(/GIRITON_API_TOKEN/);
    const result = await loadAttendanceToday("t1@intraweb.local");
    expect(result.degraded).toBe(true);
    expect(result.mock).toBe(false);
    expect(result.data.source).toBe("giriton");
    expect(result.data.status).toBe("UNKNOWN");
  });
});

describe("Kalendář ICS a SSRF", () => {
  it("parsuje ICS časy v Europe/Prague", () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:praha-1",
      "DTSTART;TZID=Europe/Prague:20260115T090000",
      "DTEND;TZID=Europe/Prague:20260115T100000",
      "SUMMARY:Porada v Praze",
      "LOCATION:Zlín",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const events = parseIcsEvents(ics, {
      from: new Date("2026-01-01T00:00:00.000Z"),
      to: new Date("2026-02-01T00:00:00.000Z"),
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.title).toBe("Porada v Praze");
    expect(events[0]?.startsAt).toBe("2026-01-15T08:00:00.000Z");
    expect(events[0]?.endsAt).toBe("2026-01-15T09:00:00.000Z");
  });

  it("blokuje http://127.0.0.1 a privátní IP", () => {
    expect(() => assertHttpsUrlShape("http://127.0.0.1/calendar.ics")).toThrow(/https/);
    expect(() => assertHttpsUrlShape("https://127.0.0.1/calendar.ics")).toThrow(/loopback|privátní/);
    expect(() => assertHttpsUrlShape("https://10.0.0.8/calendar.ics")).toThrow(/loopback|privátní/);
    expect(() => assertHttpsUrlShape("https://192.168.1.20/calendar.ics")).toThrow(/loopback|privátní/);
    expect(() => assertHttpsUrlShape("https://172.16.0.4/calendar.ics")).toThrow(/loopback|privátní/);
    expect(isBlockedIpAddress("127.0.0.1")).toBe(true);
    expect(isBlockedIpAddress("10.1.2.3")).toBe(true);
    expect(isBlockedIpAddress("192.168.0.10")).toBe(true);
    expect(isBlockedIpAddress("8.8.8.8")).toBe(false);
  });
});

describe("Slack mock, escaping a publikace", () => {
  it("escapuje Slack mrkdwn", () => {
    expect(escapeSlackMrkdwn("A & B <C>")).toBe("A &amp; B &lt;C&gt;");
  });

  it("mock zapíše událost povinné aktuality bez těla článku", async () => {
    process.env.SLACK_MODE = "mock";
    clearSlackMockEvents();
    await slackAdapter.notifyMandatoryNews({
      title: "C4 & <povinné>",
      url: "/aktuality/c4-did-zlin",
      audienceSummary: "DID a Zlín",
    });
    const events = getSlackMockEvents();
    expect(events).toHaveLength(1);
    expect(events[0]?.kind).toBe("mandatory-news");
    expect(events[0]?.text).toContain("C4 &amp; &lt;povinné&gt;");
    expect(events[0]?.text).toContain("/aktuality/c4-did-zlin");
    expect(events[0]?.text.includes("tělo článku")).toBe(false);
  });

  it("mock připraví kontrakt merch objednávky", async () => {
    process.env.SLACK_MODE = "mock";
    clearSlackMockEvents();
    await slackAdapter.notifyMerchOrder({
      orderId: "ord-1",
      userDisplayName: "T2 Zaměstnanec EPA Ostrava, Skelet",
      itemSummary: "Tričko × 1",
    });
    expect(getSlackMockEvents()[0]?.kind).toBe("merch-order");
  });

  it("publikace zůstane platná i při chybě Slack webhooku", async () => {
    const t5 = await loadIdentity("t5@intraweb.local");
    const category = await prisma.category.findFirst({ where: { slug: "novinky" } });
    if (!t5 || !category) {
      throw new Error("Chybí T5 nebo kategorie novinky.");
    }
    const article = await prisma.article.create({
      data: {
        title: "Phase4 Slack publish",
        slug: `phase4-slack-${Date.now()}`,
        perex: "Perex",
        body: [],
        status: "DRAFT",
        categoryId: category.id,
        authorId: t5.id,
        isMandatory: true,
      },
    });
    process.env.SLACK_MODE = "live";
    process.env.SLACK_WEBHOOK_MANDATORY_NEWS = "";
    const updated = await updateArticle({
      user: t5,
      id: article.id,
      status: "PUBLISHED",
    });
    expect(updated.ok).toBe(true);
    const stored = await prisma.article.findUnique({ where: { id: article.id } });
    expect(stored?.status).toBe("PUBLISHED");
    await notifyMandatoryNewsSafe(
      { title: stored?.title ?? "", url: `/aktuality/${stored?.slug ?? ""}`, audienceSummary: "test" },
      t5.id,
      article.id,
    );
    const still = await prisma.article.findUnique({ where: { id: article.id } });
    expect(still?.status).toBe("PUBLISHED");
    await prisma.article.update({ where: { id: article.id }, data: { deletedAt: new Date() } });
  });
});

describe("ADFS fail-closed mapování", () => {
  it("ignoruje neznámé skupiny a nemapuje ADMIN", () => {
    process.env.ADFS_GROUP_MAP_JSON =
      '{"TEAM_LEADER":"position:TEAM_LEADER","DID":"division:DID","ZLIN_ZA_DVOREM":"location:ZLIN_ZA_DVOREM"}';
    const mapped = mapAdfsGroups(["DID", "UNKNOWN_GROUP", "ADMIN", "Domain Admins"]);
    expect(mapped).toEqual([{ category: "division", code: "DID" }]);
  });

  it("syncGroups přiřadí jen GroupDefinition se source AD a nezmění roli", async () => {
    const t3 = await prisma.user.findUnique({ where: { email: "t3@intraweb.local" } });
    if (!t3) {
      throw new Error("Chybí T3.");
    }
    const local = await prisma.groupDefinition.upsert({
      where: { category_code: { category: "division", code: "PHASE4_LOCAL" } },
      update: { source: "LOCAL", isActive: true, name: "Phase4 local" },
      create: {
        category: "division",
        code: "PHASE4_LOCAL",
        name: "Phase4 local",
        source: "LOCAL",
        isActive: true,
      },
    });
    const original = await prisma.userGroup.findMany({ where: { userId: t3.id } });
    try {
      await adfsAdapter.syncGroups(t3.id, [
        { category: "division", code: "PHASE4_LOCAL" },
        { category: "division", code: "DID" },
        { category: "position", code: "ADMIN" },
      ]);
      const memberships = await prisma.userGroup.findMany({
        where: { userId: t3.id },
        include: { group: true },
      });
      expect(memberships.some((row) => row.groupId === local.id)).toBe(false);
      const refreshed = await prisma.user.findUnique({ where: { id: t3.id } });
      expect(refreshed?.role).toBe("USER");
      const did = memberships.find((row) => row.group.code === "DID" && row.group.source === "AD");
      const seedDid = await prisma.groupDefinition.findUnique({
        where: { category_code: { category: "division", code: "DID" } },
      });
      if (seedDid?.source === "AD") {
        expect(Boolean(did)).toBe(true);
      } else {
        expect(memberships.some((row) => row.group.code === "DID" && row.group.source === "AD")).toBe(false);
      }
    } finally {
      await prisma.userGroup.deleteMany({ where: { userId: t3.id } });
      for (const membership of original) {
        await prisma.userGroup.create({
          data: { userId: membership.userId, groupId: membership.groupId },
        });
      }
      await prisma.userGroup.deleteMany({ where: { groupId: local.id } });
      await prisma.contentAudience.deleteMany({ where: { groupId: local.id } });
      await prisma.groupDefinition.delete({ where: { id: local.id } });
    }
  });

  it("v ADFS režimu selže při chybějících env a DEV přepínač je vypnutý", () => {
    process.env.AUTH_MODE = "ADFS";
    process.env.ADFS_ISSUER = "";
    process.env.ADFS_CLIENT_ID = "";
    process.env.ADFS_CLIENT_SECRET = "";
    expect(() => assertAdfsEnv()).toThrow(/ADFS_ISSUER/);
    expect(() => adfsAdapter.getAuthConfig()).toThrow(/ADFS_CLIENT_SECRET/);
    expect(isDevAuthEnabled()).toBe(false);
  });
});
