import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { isSafeLinkUrl } from "@/lib/safe-url";
import { extractPageOutline, nextHeadingAnchorId } from "@/features/pages/page-outline";
import {
  buildDocumentTargetUrl,
  buildFilteredViewUrl,
  buildPageTargetUrl,
  detectQuickLinkTarget,
} from "@/features/dashboard/quick-link-target";
import {
  canCreateQuickLinkScope,
  canManageGlobalQuickLinks,
  canMutateQuickLink,
} from "@/lib/quick-link-access";
import { buildSidebarNav, flattenNavItems } from "@/lib/navigation";
import { MODULE_KEYS } from "@/lib/module-keys";
import { TEST_USERS } from "@/lib/test-fixtures";
import { runBulkContentAction } from "@/features/admin/bulk-content";
import { POST as articlesBulkRoute } from "@/app/api/v1/articles/bulk/route";
import { GET as articlesExportRoute } from "@/app/api/v1/articles/export/route";
import { GET as articleDetailRoute, PATCH as articlePatchRoute } from "@/app/api/v1/articles/[id]/route";
import { POST as mediaUploadRoute } from "@/app/api/v1/media/route";
import { GET as mediaGetRoute } from "@/app/api/v1/media/[id]/route";
import { deleteMediaFile } from "@/lib/media-uploads";
import { resolveArticleCoverSrc } from "@/features/dashboard/article-cover";
import { GET as adminQuickLinksRoute } from "@/app/api/v1/admin/quick-links/route";
import { GET as quickLinksRoute, POST as quickLinksPostRoute } from "@/app/api/v1/quick-links/route";
import { PATCH as quickLinkPatchRoute, DELETE as quickLinkDeleteRoute } from "@/app/api/v1/quick-links/[id]/route";
import { GET as quickLinkTargetsRoute } from "@/app/api/v1/quick-links/targets/route";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const TEST_PREFIX = "ux-wave2-test-";

async function requireIdentity(email: string): Promise<CurrentUser> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    throw new Error(`Seed identita ${email} chybí. Spusťte prisma db seed.`);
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

async function cleanupFixtures(): Promise<void> {
  const articles = await prisma.article.findMany({
    where: { slug: { startsWith: TEST_PREFIX } },
    select: { id: true },
  });
  const articleIds = articles.map((item) => item.id);
  if (articleIds.length > 0) {
    const mediaRows = await prisma.mediaAsset.findMany({
      where: { entityType: "ARTICLE", entityId: { in: articleIds } },
      select: { id: true, storagePath: true },
    });
    if (mediaRows.length > 0) {
      await prisma.mediaAsset.deleteMany({ where: { id: { in: mediaRows.map((row) => row.id) } } });
      for (const row of mediaRows) {
        await deleteMediaFile(row.storagePath);
      }
    }
    await prisma.documentChunk.deleteMany({ where: { articleId: { in: articleIds } } });
    await prisma.articleTag.deleteMany({ where: { articleId: { in: articleIds } } });
    await prisma.readReceipt.deleteMany({ where: { articleId: { in: articleIds } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "ARTICLE", entityId: { in: articleIds } } });
    await prisma.article.deleteMany({ where: { id: { in: articleIds } } });
  }

  const quickLinks = await prisma.quickLink.findMany({
    where: { title: { startsWith: TEST_PREFIX } },
    select: { id: true },
  });
  const quickLinkIds = quickLinks.map((item) => item.id);
  if (quickLinkIds.length > 0) {
    await prisma.quickLinkDismissal.deleteMany({ where: { quickLinkId: { in: quickLinkIds } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "QUICK_LINK", entityId: { in: quickLinkIds } } });
    await prisma.quickLink.deleteMany({ where: { id: { in: quickLinkIds } } });
  }
}

afterEach(async () => {
  authState.user = null;
  await cleanupFixtures();
});

describe("URL validátor, kotvy nadpisů a chytrý výběr cíle rychlých odkazů", () => {
  it("isSafeLinkUrl povolí interní #kotva a ?query, odmítne javascript:, data:, vbscript: a //evil.com", () => {
    expect(isSafeLinkUrl("/stranky/benefity#stravenky")).toBe(true);
    expect(isSafeLinkUrl("/aktuality?stitek=bozp")).toBe(true);
    expect(isSafeLinkUrl("/aktuality?kategorie=bozp&tag=bozp&povinne=1")).toBe(true);
    expect(isSafeLinkUrl("/api/v1/documents/11111111-1111-4111-8111-111111111111/download?disposition=inline")).toBe(
      true,
    );
    expect(isSafeLinkUrl("https://giriton.example.cz/app?tab=1#today")).toBe(true);
    expect(isSafeLinkUrl("mailto:hr@example.cz")).toBe(true);

    expect(isSafeLinkUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeLinkUrl("JAVASCRIPT:alert(1)")).toBe(false);
    expect(isSafeLinkUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeLinkUrl("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeLinkUrl("//evil.com/phish")).toBe(false);
    expect(isSafeLinkUrl("/\\evil.com")).toBe(false);
  });

  it("extractPageOutline generuje deterministická a unikátní id pouze pro H1/H2/H3 včetně češtiny a duplicit a vynechá H4", () => {
    const body = [
      { id: "h0", type: "heading", props: { level: 1 }, content: [{ type: "text", text: "Úvod kapitoly" }] },
      { id: "h1", type: "heading", props: { level: 2 }, content: [{ type: "text", text: "Příliš žluťoučký kůň" }] },
      { id: "h2", type: "heading", props: { level: 3 }, content: [{ type: "text", text: "Sekce" }] },
      { id: "h3", type: "heading", props: { level: 3 }, content: [{ type: "text", text: "Sekce" }] },
      { id: "h4", type: "heading", props: { level: 4 }, content: [{ type: "text", text: "Podsekce H4 mimo obsah" }] },
      { id: "h5", type: "heading", props: { level: 2 }, content: [{ type: "text", text: "???" }] },
      { id: "h6", type: "heading", props: { level: 2 }, content: [{ type: "text", text: "???" }] },
    ];

    const first = extractPageOutline(body);
    const second = extractPageOutline(body);
    expect(first).toEqual(second);
    expect(first).toEqual([
      { id: "uvod-kapitoly", text: "Úvod kapitoly", level: 1 },
      { id: "prilis-zlutoucky-kun", text: "Příliš žluťoučký kůň", level: 2 },
      { id: "sekce", text: "Sekce", level: 3 },
      { id: "sekce-2", text: "Sekce", level: 3 },
      { id: "nadpis", text: "???", level: 2 },
      { id: "nadpis-2", text: "???", level: 2 },
    ]);

    const used = new Map<string, number>();
    expect(nextHeadingAnchorId("Stravenky a občerstvení", used)).toBe("stravenky-a-obcerstveni");
    expect(nextHeadingAnchorId("Stravenky a občerstvení", used)).toBe("stravenky-a-obcerstveni-2");
  });

  it("build* a detectQuickLinkTarget správně sestaví a zpětně rozpoznají URL cílů", () => {
    const pageUrl = buildPageTargetUrl("benefity", "stravenky");
    expect(pageUrl).toBe("/stranky/benefity#stravenky");
    expect(detectQuickLinkTarget(pageUrl)).toEqual({ type: "page", slug: "benefity", anchor: "stravenky" });

    const docId = "11111111-1111-4111-8111-111111111111";
    const docUrl = buildDocumentTargetUrl(docId, "inline");
    expect(docUrl).toBe(`/api/v1/documents/${docId}/download?disposition=inline`);
    expect(detectQuickLinkTarget(docUrl)).toEqual({ type: "document", documentId: docId, disposition: "inline" });

    const filterUrl = buildFilteredViewUrl({
      section: "news",
      categorySlug: "bozp",
      tagSlug: "skoleni",
      mandatoryOnly: true,
    });
    expect(filterUrl).toBe("/aktuality?kategorie=bozp&tag=skoleni&povinne=1");
    expect(detectQuickLinkTarget(filterUrl)).toEqual({
      type: "filter",
      section: "news",
      categorySlug: "bozp",
      tagSlug: "skoleni",
      mandatoryOnly: true,
    });

    expect(detectQuickLinkTarget("https://giriton.example.cz")).toEqual({ type: "custom" });
  });

  it("navigace přesunula Rychlé odkazy do Správy obsahu pro ADMIN a EDITOR, nikoli USER", () => {
    const adminNav = buildSidebarNav(TEST_USERS.T5, MODULE_KEYS);
    const editorNav = buildSidebarNav(TEST_USERS.T4, MODULE_KEYS);
    const userNav = buildSidebarNav(TEST_USERS.T1, MODULE_KEYS);

    const adminMgmt = adminNav.find((item) => item.id === "management")?.children ?? [];
    const adminSettings = adminNav.find((item) => item.id === "settings")?.children ?? [];
    expect(adminMgmt.some((item) => item.href === "/sprava/rychle-odkazy")).toBe(true);
    expect(adminSettings.some((item) => item.href === "/nastaveni/rychle-odkazy")).toBe(false);

    const editorMgmt = editorNav.find((item) => item.id === "management")?.children ?? [];
    expect(editorMgmt.some((item) => item.href === "/sprava/rychle-odkazy")).toBe(true);

    expect(flattenNavItems(userNav).some((item) => item.href === "/sprava/rychle-odkazy")).toBe(false);

    const withoutDashboard = MODULE_KEYS.filter((key) => key !== "dashboard");
    expect(flattenNavItems(buildSidebarNav(TEST_USERS.T5, withoutDashboard)).some((item) => item.href === "/sprava/rychle-odkazy")).toBe(false);
  });

  it("canManageGlobalQuickLinks povolí ADMIN a EDITOR, odmítne USER", () => {
    expect(canManageGlobalQuickLinks(TEST_USERS.T5)).toBe(true);
    expect(canManageGlobalQuickLinks(TEST_USERS.T4)).toBe(true);
    expect(canManageGlobalQuickLinks(TEST_USERS.T1)).toBe(false);
    expect(canCreateQuickLinkScope(TEST_USERS.T4, "GLOBAL")).toBe(true);
    expect(canMutateQuickLink(TEST_USERS.T4, { scope: "GLOBAL", userId: null })).toBe(true);
    expect(canCreateQuickLinkScope(TEST_USERS.T1, "GLOBAL")).toBe(false);
    expect(canMutateQuickLink(TEST_USERS.T1, { scope: "GLOBAL", userId: null })).toBe(false);
  });
});

describe("Hromadné publikování a CSV export vybraných článků", () => {
  it("hromadné Publikovat projde pro ADMIN, nastaví publishedAt, vymaže archivedAt a fail-closed odmítne T4 bez canPublish", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const editor = await requireIdentity("t4@intraweb.local");
    const category = await prisma.category.findFirstOrThrow();

    const draft = await prisma.article.create({
      data: {
        title: `${TEST_PREFIX}koncept`,
        slug: `${TEST_PREFIX}koncept`,
        perex: "Perex konceptu",
        body: [{ id: "p1", type: "paragraph", content: [{ type: "text", text: "Obsah konceptu pro hromadné publikování." }] }],
        status: "DRAFT",
        categoryId: category.id,
        authorId: admin.id,
      },
    });
    const archived = await prisma.article.create({
      data: {
        title: `${TEST_PREFIX}archiv`,
        slug: `${TEST_PREFIX}archiv`,
        perex: "Perex archivu",
        body: [{ id: "p1", type: "paragraph", content: [{ type: "text", text: "Obsah archivovaného článku." }] }],
        status: "ARCHIVED",
        archivedAt: new Date("2026-01-10T10:00:00Z"),
        categoryId: category.id,
        authorId: admin.id,
      },
    });

    // T4 bez canPublish: API vrací 403 a doménová funkce přeskočí se stavem forbidden
    authState.user = editor;
    const editorRes = await articlesBulkRoute(
      new Request("http://localhost:3000/api/v1/articles/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [draft.id], action: "publish" }),
      }),
    );
    expect(editorRes.status).toBe(403);

    const directForbidden = await runBulkContentAction({
      user: editor,
      module: "articles",
      ids: [draft.id],
      action: "publish",
    });
    expect(directForbidden.updated).toBe(0);
    expect(directForbidden.skipped).toBe(1);
    expect(directForbidden.errors).toEqual([{ id: draft.id, issue: "forbidden" }]);

    const stillDraft = await prisma.article.findUniqueOrThrow({ where: { id: draft.id } });
    expect(stillDraft.status).toBe("DRAFT");

    // ADMIN publikuje koncept i archivovaný článek
    authState.user = admin;
    const adminRes = await articlesBulkRoute(
      new Request("http://localhost:3000/api/v1/articles/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [draft.id, archived.id], action: "publish" }),
      }),
    );
    expect(adminRes.status).toBe(200);
    const adminBody = (await adminRes.json()) as {
      data?: { updated: number; skipped: number; errors: Array<{ id: string; issue: string }> };
    };
    expect(adminBody.data?.updated).toBe(2);
    expect(adminBody.data?.skipped).toBe(0);

    const publishedDraft = await prisma.article.findUniqueOrThrow({ where: { id: draft.id } });
    const publishedArchived = await prisma.article.findUniqueOrThrow({ where: { id: archived.id } });
    expect(publishedDraft.status).toBe("PUBLISHED");
    expect(publishedDraft.publishedAt).not.toBeNull();
    expect(publishedDraft.archivedAt).toBeNull();
    expect(publishedArchived.status).toBe("PUBLISHED");
    expect(publishedArchived.publishedAt).not.toBeNull();
    expect(publishedArchived.archivedAt).toBeNull();

    // Opakovaná publikace již publikovaného přeskočí položku
    const repeatRes = await articlesBulkRoute(
      new Request("http://localhost:3000/api/v1/articles/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [draft.id], action: "publish" }),
      }),
    );
    expect(repeatRes.status).toBe(200);
    const repeatBody = (await repeatRes.json()) as {
      data?: { updated: number; skipped: number; errors: Array<{ id: string; issue: string }> };
    };
    expect(repeatBody.data?.updated).toBe(0);
    expect(repeatBody.data?.skipped).toBe(1);
    expect(repeatBody.data?.errors).toEqual([{ id: draft.id, issue: "already_published" }]);

    // AuditLog zápis existuje
    const audit = await prisma.auditLog.findFirst({
      where: { action: "ARTICLE_PUBLISH", entityId: draft.id },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).not.toBeNull();
  });

  it("CSV export podporuje výběr konkrétních ID, validuje UUID, drží nosniff/toCsv a oprávnění", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const editor = await requireIdentity("t4@intraweb.local");
    const user = await requireIdentity("t1@intraweb.local");
    const category = await prisma.category.findFirstOrThrow();

    const first = await prisma.article.create({
      data: {
        title: `=EXPORT_A ${TEST_PREFIX}1`,
        slug: `${TEST_PREFIX}csv-1`,
        perex: "První",
        body: [],
        status: "PUBLISHED",
        publishedAt: new Date(),
        categoryId: category.id,
        authorId: admin.id,
      },
    });
    const second = await prisma.article.create({
      data: {
        title: `${TEST_PREFIX}csv-druhy`,
        slug: `${TEST_PREFIX}csv-2`,
        perex: "Druhý",
        body: [],
        status: "DRAFT",
        categoryId: category.id,
        authorId: admin.id,
      },
    });

    authState.user = admin;
    const selectedRes = await articlesExportRoute(
      new Request(`http://localhost:3000/api/v1/articles/export?ids=${first.id}`),
    );
    expect(selectedRes.status).toBe(200);
    expect(selectedRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(selectedRes.headers.get("Cache-Control")).toBe("private, no-store");
    const rawBytes = new Uint8Array(await selectedRes.arrayBuffer());
    expect(Array.from(rawBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const csv = new TextDecoder("utf-8", { ignoreBOM: true }).decode(rawBytes);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(";");
    expect(csv).toContain(`'=EXPORT_A ${TEST_PREFIX}1`);
    expect(csv).not.toContain(`${TEST_PREFIX}csv-druhy`);
    expect(csv.trim().split(/\r?\n/)).toHaveLength(2);

    const invalidRes = await articlesExportRoute(
      new Request("http://localhost:3000/api/v1/articles/export?ids=neplatne-id"),
    );
    expect(invalidRes.status).toBe(422);

    authState.user = editor;
    const editorRes = await articlesExportRoute(
      new Request(`http://localhost:3000/api/v1/articles/export?ids=${first.id},${second.id}`),
    );
    expect(editorRes.status).toBe(403);

    authState.user = user;
    const userRes = await articlesExportRoute(
      new Request(`http://localhost:3000/api/v1/articles/export?ids=${first.id}`),
    );
    expect(userRes.status).toBe(403);
  });

  it("nahraný náhledový obrázek článku se uloží do coverPath, vrátí v adminPreview i /api/v1/media a lze jej odebrat", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const reader = await requireIdentity("t1@intraweb.local");
    const category = await prisma.category.findFirstOrThrow();
    const validPng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
      0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xff, 0xff, 0x3f,
      0x00, 0x05, 0xfe, 0x02, 0xfe, 0xdc, 0xcc, 0x59, 0xe7, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
      0x44, 0xae, 0x42, 0x60, 0x82,
    ]);

    const article = await prisma.article.create({
      data: {
        title: `${TEST_PREFIX}cover-test`,
        slug: `${TEST_PREFIX}cover-test`,
        perex: "Test coveru",
        body: [],
        status: "PUBLISHED",
        publishedAt: new Date(),
        categoryId: category.id,
        authorId: admin.id,
      },
    });

    authState.user = admin;
    const form = new FormData();
    form.set("file", new File([validPng], "cover.png", { type: "image/png" }));
    form.set("entityType", "ARTICLE");
    form.set("entityId", article.id);
    const uploadRes = await mediaUploadRoute(new Request("http://localhost:3000/api/v1/media", { method: "POST", body: form }));
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { data: { id: string; url: string } };

    const patchRes = await articlePatchRoute(
      new Request(`http://localhost:3000/api/v1/articles/${article.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coverMediaId: uploaded.data.id }),
      }),
      { params: Promise.resolve({ id: article.id }) },
    );
    expect(patchRes.status).toBe(200);

    const previewRes = await articleDetailRoute(
      new Request(`http://localhost:3000/api/v1/articles/${article.id}?view=adminPreview`),
      { params: Promise.resolve({ id: article.id }) },
    );
    expect(previewRes.status).toBe(200);
    const previewBody = (await previewRes.json()) as { data: { coverPath: string | null; body: unknown } };
    expect(previewBody.data.coverPath).toBe(uploaded.data.id);
    expect(resolveArticleCoverSrc(previewBody.data)).toBe(`/api/v1/media/${uploaded.data.id}`);

    // Čtenář může obrázek publikovaného článku načíst s bezpečnostními hlavičkami
    authState.user = reader;
    const mediaRes = await mediaGetRoute(new Request(`http://localhost:3000/api/v1/media/${uploaded.data.id}`), {
      params: Promise.resolve({ id: uploaded.data.id }),
    });
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get("Content-Type")).toBe("image/png");
    expect(mediaRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(mediaRes.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
    expect((await mediaRes.arrayBuffer()).byteLength).toBe(validPng.byteLength);

    // Odebrání coveru uloží coverPath = null
    authState.user = admin;
    const clearRes = await articlePatchRoute(
      new Request(`http://localhost:3000/api/v1/articles/${article.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coverMediaId: null }),
      }),
      { params: Promise.resolve({ id: article.id }) },
    );
    expect(clearRes.status).toBe(200);
    const cleared = await prisma.article.findUniqueOrThrow({ where: { id: article.id } });
    expect(cleared.coverPath).toBeNull();
  });
});

describe("QuickLink oprávnění, cíle a ModuleConfig dashboard", () => {
  it("ADMIN i EDITOR spravují GLOBAL odkazy, USER dostane 403 a vypnutý dashboard vrací 404", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const editor = await requireIdentity("t4@intraweb.local");
    const user = await requireIdentity("t1@intraweb.local");

    // EDITOR (T4) může číst, vytvořit, upravit i smazat GLOBAL rychlý odkaz
    authState.user = editor;
    const editorList = await adminQuickLinksRoute(new Request("http://localhost:3000/api/v1/admin/quick-links"));
    expect(editorList.status).toBe(200);

    const editorCreate = await quickLinksPostRoute(
      new Request("http://localhost:3000/api/v1/quick-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: "GLOBAL",
          title: `${TEST_PREFIX}editor-global`,
          url: "/aktuality?tag=bozp",
          icon: "Link2",
          isForced: false,
          sortOrder: 10,
          groupIds: [],
        }),
      }),
    );
    expect(editorCreate.status).toBe(201);
    const createdBody = (await editorCreate.json()) as { data?: { id: string; scope: string } };
    const createdId = createdBody.data?.id;
    expect(createdId).toBeTruthy();
    if (!createdId) {
      return;
    }

    // USER (T1) dostane 403 na admin list, vytvoření GLOBAL, úpravu GLOBAL i smazání GLOBAL
    authState.user = user;
    const userList = await adminQuickLinksRoute(new Request("http://localhost:3000/api/v1/admin/quick-links"));
    expect(userList.status).toBe(403);

    const userCreateGlobal = await quickLinksPostRoute(
      new Request("http://localhost:3000/api/v1/quick-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: "GLOBAL",
          title: `${TEST_PREFIX}user-global`,
          url: "/aktuality",
          icon: "Link2",
        }),
      }),
    );
    expect(userCreateGlobal.status).toBe(403);

    const userPatchGlobal = await quickLinkPatchRoute(
      new Request(`http://localhost:3000/api/v1/quick-links/${createdId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${TEST_PREFIX}stolen`,
          url: "/aktuality",
          icon: "Link2",
        }),
      }),
      { params: Promise.resolve({ id: createdId }) },
    );
    expect(userPatchGlobal.status).toBe(403);

    const userDeleteGlobal = await quickLinkDeleteRoute(
      new Request(`http://localhost:3000/api/v1/quick-links/${createdId}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: createdId }) },
    );
    expect(userDeleteGlobal.status).toBe(403);

    // EDITOR upraví a ADMIN smaže GLOBAL odkaz
    authState.user = editor;
    const editorPatch = await quickLinkPatchRoute(
      new Request(`http://localhost:3000/api/v1/quick-links/${createdId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${TEST_PREFIX}editor-global-updated`,
          url: "/stranky/benefity#stravenky",
          icon: "BookOpen",
          isForced: true,
          sortOrder: 5,
          groupIds: [],
        }),
      }),
      { params: Promise.resolve({ id: createdId }) },
    );
    expect(editorPatch.status).toBe(200);

    // Targets endpoint vrací publikované stránky, dokumenty, kategorie a štítky
    const targetsRes = await quickLinkTargetsRoute(
      new Request("http://localhost:3000/api/v1/quick-links/targets?scope=GLOBAL"),
    );
    expect(targetsRes.status).toBe(200);
    const targetsBody = (await targetsRes.json()) as {
      data?: { pages: Array<{ slug: string; headings: unknown[] }>; documents: unknown[]; categories: unknown[] };
    };
    expect(Array.isArray(targetsBody.data?.pages)).toBe(true);
    expect(Array.isArray(targetsBody.data?.documents)).toBe(true);
    expect(Array.isArray(targetsBody.data?.categories)).toBe(true);

    authState.user = admin;
    const adminDelete = await quickLinkDeleteRoute(
      new Request(`http://localhost:3000/api/v1/quick-links/${createdId}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: createdId }) },
    );
    expect(adminDelete.status).toBe(200);

    // Vypnutý modul dashboard -> 404 MODULE_DISABLED na všech quick-links endpointech
    await prisma.moduleConfig.update({ where: { moduleKey: "dashboard" }, data: { enabled: false } });
    try {
      const [res1, res2, res3] = await Promise.all([
        quickLinksRoute(new Request("http://localhost:3000/api/v1/quick-links")),
        adminQuickLinksRoute(new Request("http://localhost:3000/api/v1/admin/quick-links")),
        quickLinkTargetsRoute(new Request("http://localhost:3000/api/v1/quick-links/targets")),
      ]);
      for (const res of [res1, res2, res3]) {
        expect(res.status).toBe(404);
        const body = (await res.json()) as { error?: { code?: string } };
        expect(body.error?.code).toBe("MODULE_DISABLED");
      }
    } finally {
      await prisma.moduleConfig.update({ where: { moduleKey: "dashboard" }, data: { enabled: true } });
    }
  });
});
