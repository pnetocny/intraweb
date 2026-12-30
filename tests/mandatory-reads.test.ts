import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { TEST_CONTENT } from "@/lib/test-fixtures";
import { canAccessContent, canOpenMandatoryReadOverview, canViewMandatoryReadArticle } from "@/lib/permissions";
import { buildSidebarNav } from "@/lib/navigation";
import { MODULE_KEYS } from "@/lib/module-keys";
import { GET as listRoute } from "@/app/api/v1/mandatory-reads/route";
import { GET as detailRoute } from "@/app/api/v1/mandatory-reads/[id]/route";
import { GET as exportRoute } from "@/app/api/v1/mandatory-reads/[id]/export/route";
import { listMandatoryReadSummaries } from "@/features/admin/read-receipt-report";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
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

async function requireIdentity(email: string): Promise<CurrentUser> {
  const user = await loadIdentity(email);
  if (!user) {
    throw new Error(`Seed identita ${email} chybí. Spusťte prisma db seed.`);
  }
  return user;
}

async function restoreT4Permissions(): Promise<void> {
  const editor = await prisma.user.findUnique({ where: { email: "t4@intraweb.local" } });
  if (!editor) {
    return;
  }
  await prisma.editorPermission.updateMany({
    where: { userId: editor.id, moduleKey: "news" },
    data: {
      canView: true,
      canCreate: true,
      canEdit: true,
      canPublish: false,
      canDelete: false,
      canManage: false,
      canMarkMandatory: false,
      canViewReceipts: false,
    },
  });
}

afterEach(async () => {
  authState.user = null;
  await restoreT4Permissions();
});

describe("Oprávnění přehledu povinného čtení", () => {
  it("ADMIN vidí položku menu, T4 jen jako autor a USER ji nevidí", () => {
    const t5Nav = buildSidebarNav(
      {
        id: "t5",
        role: "ADMIN",
        isActive: true,
        groups: [],
      },
      MODULE_KEYS,
    );
    const t5Management = t5Nav.find((item) => item.id === "management")?.children ?? [];
    expect(t5Management.some((item) => item.href === "/sprava/povinne-cteni")).toBe(true);

    const t4Without = buildSidebarNav(
      {
        id: "t4",
        role: "EDITOR",
        isActive: true,
        groups: [],
        editorPermissions: [
          {
            moduleKey: "news",
            canView: true,
            canCreate: true,
            canEdit: true,
            canPublish: false,
            canDelete: false,
            canManage: false,
            canMarkMandatory: false,
            canViewReceipts: false,
          },
        ],
      },
      MODULE_KEYS,
    );
    const t4WithoutManagement = t4Without.find((item) => item.id === "management")?.children ?? [];
    expect(t4WithoutManagement.some((item) => item.href === "/sprava/povinne-cteni")).toBe(false);

    const t4Author = buildSidebarNav(
      {
        id: "t4",
        role: "EDITOR",
        isActive: true,
        groups: [],
        editorPermissions: [
          {
            moduleKey: "news",
            canView: true,
            canCreate: true,
            canEdit: true,
            canPublish: false,
            canDelete: false,
            canManage: false,
            canMarkMandatory: false,
            canViewReceipts: false,
          },
        ],
      },
      MODULE_KEYS,
      [],
      { authoredMandatoryRead: true },
    );
    const t4AuthorManagement = t4Author.find((item) => item.id === "management")?.children ?? [];
    expect(t4AuthorManagement.some((item) => item.href === "/sprava/povinne-cteni")).toBe(true);

    expect(canOpenMandatoryReadOverview({ id: "t1", role: "USER", isActive: true, groups: [] }, false)).toBe(false);
  });

  it("ADMIN vidí všechny povinné články, T4 jako autor jen svůj a USER dostane 403", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const editor = await requireIdentity("t4@intraweb.local");
    const reader = await requireIdentity("t1@intraweb.local");
    const own = await prisma.article.findUnique({ where: { slug: "testovaci-povinna-zprava-editora" } });
    const foreign = await prisma.article.findUnique({ where: { slug: "c4-did-zlin" } });
    if (!own || !foreign) {
      throw new Error("Chybí seed povinných článků.");
    }

    expect(canViewMandatoryReadArticle(admin, foreign)).toBe(true);
    expect(canViewMandatoryReadArticle(editor, own)).toBe(true);
    expect(canViewMandatoryReadArticle(editor, foreign)).toBe(false);

    authState.user = admin;
    const adminList = await listRoute(new Request("http://localhost:3001/api/v1/mandatory-reads"));
    expect(adminList.status).toBe(200);
    const adminBody = (await adminList.json()) as { data: Array<{ id: string; slug: string }> };
    expect(adminBody.data.some((item) => item.slug === "c4-did-zlin")).toBe(true);
    expect(adminBody.data.some((item) => item.slug === "testovaci-povinna-zprava-editora")).toBe(true);
    expect(adminBody.data.some((item) => item.slug === "aktualizace-smernice-bozp")).toBe(true);

    authState.user = editor;
    const editorList = await listRoute(new Request("http://localhost:3001/api/v1/mandatory-reads"));
    expect(editorList.status).toBe(200);
    const editorBody = (await editorList.json()) as { data: Array<{ id: string; slug: string }> };
    expect(editorBody.data.some((item) => item.slug === "testovaci-povinna-zprava-editora")).toBe(true);
    expect(editorBody.data.some((item) => item.slug === "c4-did-zlin")).toBe(false);
    expect(editorBody.data.some((item) => item.slug === "aktualizace-smernice-bozp")).toBe(false);
    const returnedArticles = await prisma.article.findMany({
      where: { id: { in: editorBody.data.map((item) => item.id) } },
      select: { authorId: true },
    });
    expect(returnedArticles.every((article) => article.authorId === editor.id)).toBe(true);

    const editorOwnDetail = await detailRoute(new Request(`http://localhost:3001/api/v1/mandatory-reads/${own.id}`), {
      params: Promise.resolve({ id: own.id }),
    });
    expect(editorOwnDetail.status).toBe(200);

    const editorOwnCsv = await exportRoute(
      new Request(`http://localhost:3001/api/v1/mandatory-reads/${own.id}/export`),
      { params: Promise.resolve({ id: own.id }) },
    );
    expect(editorOwnCsv.status).toBe(200);
    const csvBytes = new Uint8Array(await editorOwnCsv.arrayBuffer());
    expect(Array.from(csvBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const csv = new TextDecoder("utf-8").decode(csvBytes);
    expect(csv).toContain(";");

    const editorForeignDetail = await detailRoute(
      new Request(`http://localhost:3001/api/v1/mandatory-reads/${foreign.id}`),
      { params: Promise.resolve({ id: foreign.id }) },
    );
    expect(editorForeignDetail.status).toBe(403);

    const editorForeignCsv = await exportRoute(
      new Request(`http://localhost:3001/api/v1/mandatory-reads/${foreign.id}/export`),
      { params: Promise.resolve({ id: foreign.id }) },
    );
    expect(editorForeignCsv.status).toBe(403);

    authState.user = reader;
    const userList = await listRoute(new Request("http://localhost:3001/api/v1/mandatory-reads"));
    expect(userList.status).toBe(403);
    const userDetail = await detailRoute(new Request(`http://localhost:3001/api/v1/mandatory-reads/${own.id}`), {
      params: Promise.resolve({ id: own.id }),
    });
    expect(userDetail.status).toBe(403);
    const userCsv = await exportRoute(new Request(`http://localhost:3001/api/v1/mandatory-reads/${own.id}/export`), {
      params: Promise.resolve({ id: own.id }),
    });
    expect(userCsv.status).toBe(403);
  });

  it("EDITOR s canViewReceipts vidí přehled včetně cizích článků", async () => {
    const editor = await requireIdentity("t4@intraweb.local");
    await prisma.editorPermission.updateMany({
      where: { userId: editor.id, moduleKey: "news" },
      data: { canViewReceipts: true },
    });
    const refreshed = await requireIdentity("t4@intraweb.local");
    authState.user = refreshed;

    const list = await listRoute(new Request("http://localhost:3001/api/v1/mandatory-reads"));
    expect(list.status).toBe(200);
    const body = (await list.json()) as { data: Array<{ slug: string }> };
    expect(body.data.some((item) => item.slug === "c4-did-zlin")).toBe(true);
    expect(body.data.some((item) => item.slug === "testovaci-povinna-zprava-editora")).toBe(true);

    const foreign = await prisma.article.findUnique({ where: { slug: "c4-did-zlin" } });
    if (!foreign) {
      throw new Error("Chybí C4.");
    }
    const detail = await detailRoute(new Request(`http://localhost:3001/api/v1/mandatory-reads/${foreign.id}`), {
      params: Promise.resolve({ id: foreign.id }),
    });
    expect(detail.status).toBe(200);
  });

  it("confirmedCount / totalRecipients u C4 odpovídá ABAC matici", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const c4 = await prisma.article.findUnique({ where: { slug: "c4-did-zlin" } });
    if (!c4) {
      throw new Error("Chybí C4.");
    }

    const users = await prisma.user.findMany({
      where: { isActive: true },
      include: { groups: { include: { group: true } } },
    });
    const expectedRecipients = users.filter(
      (user) =>
        canAccessContent({
          user: {
            id: user.id,
            role: user.role,
            isActive: user.isActive,
            groups: user.groups
              .filter((membership) => membership.group.isActive)
              .map((membership) => ({
                category: membership.group.category,
                code: membership.group.code,
                isActive: membership.group.isActive,
              })),
          },
          targetGroups: TEST_CONTENT.C4,
          moduleEnabled: true,
          status: "PUBLISHED",
          view: "reader",
          moduleKey: "news",
        }) === "ALLOW",
    );
    const receipts = await prisma.readReceipt.findMany({
      where: { articleId: c4.id, articleVersion: c4.version },
    });
    const expectedConfirmed = expectedRecipients.filter((user) =>
      receipts.some((receipt) => receipt.userId === user.id),
    ).length;

    const t1 = expectedRecipients.some((user) => user.email === "t1@intraweb.local");
    const t3 = expectedRecipients.some((user) => user.email === "t3@intraweb.local");
    expect(t1).toBe(true);
    expect(t3).toBe(false);

    const summaries = await listMandatoryReadSummaries(admin);
    expect(summaries.ok).toBe(true);
    if (!summaries.ok) {
      return;
    }
    const row = summaries.data.find((item) => item.slug === "c4-did-zlin");
    expect(row).toBeDefined();
    expect(row?.totalRecipients).toBe(expectedRecipients.length);
    expect(row?.confirmedCount).toBe(expectedConfirmed);
    expect(row?.pendingCount).toBe(expectedRecipients.length - expectedConfirmed);
  });
});
