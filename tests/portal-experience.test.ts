import "dotenv/config";
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { isSafeLinkUrl } from "@/lib/safe-url";
import { parseQuickLinkInput } from "@/features/dashboard/quick-link-input";
import { canCreateQuickLinkScope, canMutateQuickLink } from "@/lib/quick-link-access";
import {
  createQuickLink,
  deleteQuickLink,
  updateQuickLink,
} from "@/features/dashboard/quick-link-service";
import {
  canSnoozeMandatoryModal,
  isMandatorySnoozeActive,
  parseMandatoryReminderMinutes,
  shouldOpenMandatoryModal,
  snoozeWritesReadReceipt,
} from "@/lib/mandatory-snooze";
import { setMandatoryReminderMinutes } from "@/lib/news-settings";
import { listReaderArticles } from "@/features/news/article-service";
import {
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
  setInAppNotificationsEnabled,
} from "@/features/notifications/notification-service";
import { meetsWcagAa } from "@/lib/contrast";
import type { CurrentUser } from "@/lib/current-user";
import { TEST_USERS } from "@/lib/test-fixtures";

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

describe("tmavý motiv WCAG AA", () => {
  it("text a stavové barvy splní 4.5:1", () => {
    expect(meetsWcagAa("#f4f7fa", "#12161c")).toBe(true);
    expect(meetsWcagAa("#c5ced6", "#12161c")).toBe(true);
    expect(meetsWcagAa("#c5ced6", "#1b222c")).toBe(true);
    expect(meetsWcagAa("#0c1420", "#9eb6d9")).toBe(true);
    expect(meetsWcagAa("#9eb6d9", "#12161c")).toBe(true);
    expect(meetsWcagAa("#f4f7fa", "#243044")).toBe(true);
    expect(meetsWcagAa("#f4f7fa", "#1a3338")).toBe(true);
    expect(meetsWcagAa("#86efac", "#14532d")).toBe(true);
    expect(meetsWcagAa("#fde68a", "#78350f")).toBe(true);
    expect(meetsWcagAa("#fecaca", "#7f1d1d")).toBe(true);
    expect(meetsWcagAa("#bfdbfe", "#1e3a8a")).toBe(true);
    expect(meetsWcagAa("#ffffff", "#991b1b")).toBe(true);
    expect(meetsWcagAa("#f4f7fa", "#1b222c")).toBe(true);
    expect(meetsWcagAa("#f4f7fa", "#1a212b")).toBe(true);
    expect(meetsWcagAa("#c5ced6", "#1a212b")).toBe(true);
    expect(meetsWcagAa("#9eb6d9", "#1b222c")).toBe(true);
    expect(meetsWcagAa("#9eb6d9", "#1a212b")).toBe(true);
    expect(meetsWcagAa("#fecaca", "#12161c")).toBe(true);
    expect(meetsWcagAa("#fecaca", "#1a212b")).toBe(true);
  });
});

describe("povinné čtení — odklad a interval", () => {
  it("prvních 10 s nelze odložit a odklad nezapisuje ReadReceipt", () => {
    expect(canSnoozeMandatoryModal(9_999)).toBe(false);
    expect(canSnoozeMandatoryModal(10_000)).toBe(true);
    expect(snoozeWritesReadReceipt()).toBe(false);
  });

  it("po odkladu se modal znovu otevře až po intervalu", () => {
    const snoozedAt = 1_000_000;
    expect(
      shouldOpenMandatoryModal({
        snoozedAt,
        now: snoozedAt + 30 * 60_000,
        reminderMinutes: 60,
        forceOpen: false,
      }),
    ).toBe(false);
    expect(
      shouldOpenMandatoryModal({
        snoozedAt,
        now: snoozedAt + 61 * 60_000,
        reminderMinutes: 60,
        forceOpen: false,
      }),
    ).toBe(true);
    expect(isMandatorySnoozeActive({ snoozedAt, now: snoozedAt + 1_000, reminderMinutes: 0 })).toBe(true);
  });

  it("interval 0–1440 je platný, jinak ne", () => {
    expect(parseMandatoryReminderMinutes(60)).toBe(60);
    expect(parseMandatoryReminderMinutes(0)).toBe(0);
    expect(parseMandatoryReminderMinutes(1440)).toBe(1440);
    expect(parseMandatoryReminderMinutes(1441)).toBeNull();
    expect(parseMandatoryReminderMinutes(-1)).toBeNull();
  });
});

describe("rychlé odkazy — validace a oprávnění", () => {
  it("javascript: URL je odmítnutá", () => {
    expect(isSafeLinkUrl("javascript:alert(1)")).toBe(false);
    const parsed = parseQuickLinkInput(
      { title: "Útok", url: "javascript:alert(1)", icon: "Link2" },
      { allowForced: false },
    );
    expect(parsed.ok).toBe(false);
  });

  it("USER nesmí měnit GLOBAL ani cizí USER odkaz", () => {
    expect(canCreateQuickLinkScope(TEST_USERS.T2, "GLOBAL")).toBe(false);
    expect(canMutateQuickLink(TEST_USERS.T2, { scope: "GLOBAL", userId: null })).toBe(false);
    expect(canMutateQuickLink(TEST_USERS.T2, { scope: "USER", userId: "someone-else" })).toBe(false);
    expect(canMutateQuickLink(TEST_USERS.T5, { scope: "GLOBAL", userId: null })).toBe(true);
  });
});

describe("rychlé odkazy, notifikace, interval a filtr povinných", () => {
  it("CRUD osobního odkazu, zákaz GLOBAL pro USER a bezpečná URL", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t2 = await loadIdentity("t2@intraweb.local");
    const t5 = await loadIdentity("t5@intraweb.local");
    if (!t1 || !t2 || !t5) {
      throw new Error("Seed identit chybí. Spusťte prisma db seed.");
    }

    const unsafe = await createQuickLink(t1, {
      scope: "USER",
      title: "Nebezpečný",
      url: "javascript:alert(1)",
      icon: "Link2",
    });
    expect(unsafe.ok).toBe(false);

    const forbiddenGlobal = await createQuickLink(t1, {
      scope: "GLOBAL",
      title: "Cizí firemní",
      url: "/dokumenty",
      icon: "FileText",
    });
    expect(forbiddenGlobal).toEqual({ ok: false, code: "FORBIDDEN" });

    const created = await createQuickLink(t1, {
      scope: "USER",
      title: "Test osobní odkaz T1",
      url: "/profil",
      icon: "Home",
      sortOrder: 1,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }

    const stolen = await updateQuickLink(t2, created.link.id, {
      title: "Ukradený",
      url: "/profil",
      icon: "Home",
    });
    expect(stolen.ok).toBe(false);

    const global = await prisma.quickLink.findFirst({ where: { scope: "GLOBAL" } });
    if (!global) {
      throw new Error("Seed firemních rychlých odkazů chybí.");
    }
    const userEditsGlobal = await updateQuickLink(t1, global.id, {
      title: global.title,
      url: global.url,
      icon: global.icon,
      isForced: true,
      sortOrder: global.sortOrder,
    });
    expect(userEditsGlobal.ok).toBe(false);

    const updated = await updateQuickLink(t1, created.link.id, {
      title: "Test osobní odkaz T1 upravený",
      url: "/kalendar",
      icon: "CalendarDays",
      sortOrder: 2,
    });
    expect(updated.ok).toBe(true);

    const removed = await deleteQuickLink(t1, created.link.id);
    expect(removed.ok).toBe(true);
  });

  it("notifikace lze označit jako přečtené a uživatel je může vypnout", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    if (!t1) {
      throw new Error("Seed identity T1 chybí.");
    }
    const created = await prisma.notification.create({
      data: {
        userId: t1.id,
        type: "TEST",
        title: "Testovací notifikace",
        body: "Ověření přečtení.",
        href: "/aktuality",
      },
    });
    const before = await listNotificationsForUser(t1);
    expect(before.unreadCount).toBeGreaterThan(0);

    const marked = await markNotificationRead(t1, created.id);
    expect(marked?.readAt).not.toBeNull();

    await prisma.notification.create({
      data: {
        userId: t1.id,
        type: "TEST",
        title: "Druhá testovací notifikace",
        body: "Ověření hromadného přečtení.",
      },
    });
    const markedAll = await markAllNotificationsRead(t1);
    expect(markedAll).toBeGreaterThan(0);

    await setInAppNotificationsEnabled(t1, false);
    const disabled = await listNotificationsForUser(t1);
    expect(disabled.inAppNotificationsEnabled).toBe(false);
    expect(disabled.unreadCount).toBe(0);
    await setInAppNotificationsEnabled(t1, true);

    await prisma.notification.deleteMany({
      where: { userId: t1.id, type: "TEST" },
    });
  });

  it("interval povinných zpráv smí měnit jen ADMIN", async () => {
    const t2 = await loadIdentity("t2@intraweb.local");
    const t5 = await loadIdentity("t5@intraweb.local");
    if (!t2 || !t5) {
      throw new Error("Seed identit T2/T5 chybí.");
    }
    const denied = await setMandatoryReminderMinutes(t2, 15);
    expect(denied).toEqual({ ok: false, code: "FORBIDDEN" });
    const invalid = await setMandatoryReminderMinutes(t5, 2000);
    expect(invalid).toEqual({ ok: false, code: "VALIDATION_ERROR" });
    const saved = await setMandatoryReminderMinutes(t5, 45);
    expect(saved).toEqual({ ok: true, minutes: 45 });
    await setMandatoryReminderMinutes(t5, 60);
  });

  it("filtr povinných aktualit vrátí jen isMandatory", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    if (!t1) {
      throw new Error("Seed identity T1 chybí.");
    }
    const mandatory = await listReaderArticles(t1, { mandatoryOnly: true });
    expect(mandatory.length).toBeGreaterThan(0);
    expect(mandatory.every((article) => article.isMandatory)).toBe(true);
  });
});
