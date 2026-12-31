import "dotenv/config";
import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { replaceAudience } from "@/lib/audience";
import {
  createPage,
  listReaderPages,
  movePageSortOrder,
  normalizeSiblingSortOrders,
  trashPageWithChildren,
  updatePage,
} from "@/features/pages/page-service";
import { restoreContentFromTrash } from "@/features/admin/trash-service";
import { arrangeManagedPages, filterManagedPagesWithAncestors } from "@/features/pages/page-manage-tree";
import { pageNavChildren, buildSidebarNav } from "@/lib/navigation";
import { MODULE_KEYS } from "@/lib/module-keys";
import { updateArticle } from "@/features/news/article-service";
import { updateDocument } from "@/features/documents/document-service";
import { updateForm } from "@/features/forms/form-service";
import { runBulkContentAction } from "@/features/admin/bulk-content";
import { wouldCreatePageCycle } from "@/features/pages/page-tree";
import { lifecycleDatesForStatus } from "@/lib/content-lifecycle";
import { buildStorageFileName, deleteStoredFile, saveUploadBytes, sha256Hex } from "@/lib/uploads";

const PAGE_PREFIX = "qa-hierarchie-";
const ARTICLE_PREFIX = "qa-lifecycle-clanek-";
const DOCUMENT_PREFIX = "qa-lifecycle-dokument-";
const FORM_PREFIX = "qa-lifecycle-formular-";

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

async function cleanupQaFixtures(): Promise<void> {
  const pages = await prisma.page.findMany({
    where: {
      OR: [
        { slug: { startsWith: PAGE_PREFIX } },
        { slug: { startsWith: "qa-poradi-" } },
        { title: { startsWith: "QA hierarchie" } },
        { title: { startsWith: "QA pořadí" } },
        { title: { startsWith: "QA tajný" } },
        { title: { startsWith: "QA veřejná" } },
        { title: { startsWith: "QA lifecycle" } },
      ],
    },
    select: { id: true },
  });
  const pageIds = pages.map((page) => page.id);
  if (pageIds.length > 0) {
    await prisma.page.updateMany({ where: { id: { in: pageIds } }, data: { parentId: null } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "PAGE", entityId: { in: pageIds } } });
    await prisma.page.deleteMany({ where: { id: { in: pageIds } } });
    await prisma.$transaction((tx) => normalizeSiblingSortOrders(tx, null));
  }

  const articles = await prisma.article.findMany({
    where: { slug: { startsWith: ARTICLE_PREFIX } },
    select: { id: true },
  });
  const articleIds = articles.map((article) => article.id);
  if (articleIds.length > 0) {
    await prisma.documentChunk.deleteMany({ where: { articleId: { in: articleIds } } });
    await prisma.articleTag.deleteMany({ where: { articleId: { in: articleIds } } });
    await prisma.readReceipt.deleteMany({ where: { articleId: { in: articleIds } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "ARTICLE", entityId: { in: articleIds } } });
    await prisma.article.deleteMany({ where: { id: { in: articleIds } } });
  }

  const documents = await prisma.document.findMany({
    where: { title: { startsWith: DOCUMENT_PREFIX } },
    select: { id: true, storagePath: true },
  });
  const documentIds = documents.map((document) => document.id);
  if (documentIds.length > 0) {
    await prisma.documentChunk.deleteMany({ where: { documentId: { in: documentIds } } });
    await prisma.documentTag.deleteMany({ where: { documentId: { in: documentIds } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "DOCUMENT", entityId: { in: documentIds } } });
    await prisma.document.deleteMany({ where: { id: { in: documentIds } } });
    for (const document of documents) {
      await deleteStoredFile(document.storagePath);
    }
  }

  const forms = await prisma.formDefinition.findMany({
    where: { slug: { startsWith: FORM_PREFIX } },
    select: { id: true },
  });
  const formIds = forms.map((form) => form.id);
  if (formIds.length > 0) {
    await prisma.formSubmission.deleteMany({ where: { formId: { in: formIds } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "FORM", entityId: { in: formIds } } });
    await prisma.formDefinition.deleteMany({ where: { id: { in: formIds } } });
  }
}

afterEach(async () => {
  await cleanupQaFixtures();
});

describe("životní datumy obsahu", () => {
  it("při publikaci nastaví publishedAt a při archivaci archivedAt, návrat do konceptu archivedAt smaže", () => {
    const published = lifecycleDatesForStatus({
      nextStatus: "PUBLISHED",
      previousStatus: "DRAFT",
      publishedAt: null,
      archivedAt: null,
      now: new Date("2026-12-29T10:00:00.000Z"),
    });
    expect(published.publishedAt?.toISOString()).toBe("2026-12-29T10:00:00.000Z");
    expect(published.archivedAt).toBeNull();

    const archived = lifecycleDatesForStatus({
      nextStatus: "ARCHIVED",
      previousStatus: "PUBLISHED",
      publishedAt: published.publishedAt,
      archivedAt: null,
      now: new Date("2026-12-29T11:00:00.000Z"),
    });
    expect(archived.archivedAt?.toISOString()).toBe("2026-12-29T11:00:00.000Z");

    const draft = lifecycleDatesForStatus({
      nextStatus: "DRAFT",
      previousStatus: "ARCHIVED",
      publishedAt: archived.publishedAt,
      archivedAt: archived.archivedAt,
    });
    expect(draft.archivedAt).toBeNull();
    expect(draft.publishedAt?.toISOString()).toBe("2026-12-29T10:00:00.000Z");
  });
});

describe("hierarchie stránek", () => {
  it("odmítne self-parent i cyklus předek → potomek → předek", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const parent = await createPage({
      user: admin,
      title: "QA hierarchie rodič",
      body: [{ type: "paragraph", content: [{ type: "text", text: "Rodič", styles: {} }] }],
      groupIds: [],
    });
    const child = await createPage({
      user: admin,
      title: "QA hierarchie potomek",
      body: [{ type: "paragraph", content: [{ type: "text", text: "Potomek", styles: {} }] }],
      groupIds: [],
      parentId: parent.ok ? parent.page.id : null,
    });
    expect(parent.ok && child.ok).toBe(true);
    if (!parent.ok || !child.ok) {
      return;
    }
    await prisma.page.update({ where: { id: parent.page.id }, data: { slug: `${PAGE_PREFIX}rodic` } });
    await prisma.page.update({ where: { id: child.page.id }, data: { slug: `${PAGE_PREFIX}potomek` } });

    const selfParent = await updatePage({ user: admin, id: parent.page.id, parentId: parent.page.id });
    expect(selfParent.ok).toBe(false);
    if (!selfParent.ok) {
      expect(selfParent.issue).toBe("self_parent");
    }

    const cycle = await updatePage({ user: admin, id: parent.page.id, parentId: child.page.id });
    expect(cycle.ok).toBe(false);
    if (!cycle.ok) {
      expect(cycle.issue).toBe("cycle");
    }

    expect(
      wouldCreatePageCycle({
        pageId: parent.page.id,
        parentId: child.page.id,
        parentById: new Map([
          [parent.page.id, null],
          [child.page.id, parent.page.id],
        ]),
      }),
    ).toBe(true);
  });

  it("přeřadí sortOrder mezi sourozenci tlačítky nahoru a dolů", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const hub = await createPage({
      user: admin,
      title: "QA hierarchie pořadí hub",
      body: [{ type: "paragraph", content: [{ type: "text", text: "Hub", styles: {} }] }],
      groupIds: [],
      isHub: true,
    });
    expect(hub.ok).toBe(true);
    if (!hub.ok) {
      return;
    }
    await prisma.page.update({ where: { id: hub.page.id }, data: { slug: `${PAGE_PREFIX}poradi-hub` } });
    const first = await createPage({
      user: admin,
      title: "QA pořadí A",
      body: [{ type: "paragraph", content: [{ type: "text", text: "A", styles: {} }] }],
      groupIds: [],
      parentId: hub.page.id,
      sortOrder: 10,
    });
    const second = await createPage({
      user: admin,
      title: "QA pořadí B",
      body: [{ type: "paragraph", content: [{ type: "text", text: "B", styles: {} }] }],
      groupIds: [],
      parentId: hub.page.id,
      sortOrder: 20,
    });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) {
      return;
    }
    await prisma.page.update({ where: { id: first.page.id }, data: { slug: `${PAGE_PREFIX}poradi-a` } });
    await prisma.page.update({ where: { id: second.page.id }, data: { slug: `${PAGE_PREFIX}poradi-b` } });

    const moved = await movePageSortOrder({ user: admin, id: second.page.id, direction: "up" });
    expect(moved.ok).toBe(true);
    const reloadedFirst = await prisma.page.findUnique({ where: { id: first.page.id } });
    const reloadedSecond = await prisma.page.findUnique({ where: { id: second.page.id } });
    expect(reloadedSecond?.sortOrder).toBe(1);
    expect(reloadedFirst?.sortOrder).toBe(2);
  });

  it("přesun první/poslední položky nikdy nevytvoří záporné ani nulové sortOrder a drží sourozence 1..N", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const hub = await createPage({
      user: admin,
      title: "QA hierarchie normalizace hub",
      body: [{ type: "paragraph", content: [{ type: "text", text: "Hub", styles: {} }] }],
      groupIds: [],
      isHub: true,
    });
    expect(hub.ok).toBe(true);
    if (!hub.ok) {
      return;
    }
    await prisma.page.update({ where: { id: hub.page.id }, data: { slug: `${PAGE_PREFIX}norm-hub` } });

    const a = await createPage({
      user: admin,
      title: "QA pořadí 1 Alfa",
      body: [{ type: "paragraph", content: [{ type: "text", text: "A", styles: {} }] }],
      groupIds: [],
      parentId: hub.page.id,
    });
    const b = await createPage({
      user: admin,
      title: "QA pořadí 2 Beta",
      body: [{ type: "paragraph", content: [{ type: "text", text: "B", styles: {} }] }],
      groupIds: [],
      parentId: hub.page.id,
    });
    const c = await createPage({
      user: admin,
      title: "QA pořadí 3 Gama",
      body: [{ type: "paragraph", content: [{ type: "text", text: "C", styles: {} }] }],
      groupIds: [],
      parentId: hub.page.id,
    });
    expect(a.ok && b.ok && c.ok).toBe(true);
    if (!a.ok || !b.ok || !c.ok) {
      return;
    }
    await prisma.page.update({ where: { id: a.page.id }, data: { slug: `${PAGE_PREFIX}norm-a`, sortOrder: 0 } });
    await prisma.page.update({ where: { id: b.page.id }, data: { slug: `${PAGE_PREFIX}norm-b`, sortOrder: 0 } });
    await prisma.page.update({ where: { id: c.page.id }, data: { slug: `${PAGE_PREFIX}norm-c`, sortOrder: -3 } });

    // Přesun první položky nahoru a poslední dolů musí normalizovat 1..N bez záporných hodnot
    const moveFirstUp = await movePageSortOrder({ user: admin, id: c.page.id, direction: "up" });
    expect(moveFirstUp).toEqual({ ok: true, moved: false });
    const moveLastDown = await movePageSortOrder({ user: admin, id: b.page.id, direction: "down" });
    expect(moveLastDown).toEqual({ ok: true, moved: false });

    const afterBoundary = await prisma.page.findMany({
      where: { parentId: hub.page.id, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }],
      select: { id: true, sortOrder: true },
    });
    expect(afterBoundary.map((row) => row.sortOrder)).toEqual([1, 2, 3]);
    expect(afterBoundary.every((row) => row.sortOrder >= 1)).toBe(true);

    // Opakované přesuny nahoru a dolů zachovají 1..N
    await movePageSortOrder({ user: admin, id: b.page.id, direction: "up" });
    await movePageSortOrder({ user: admin, id: b.page.id, direction: "up" });
    await movePageSortOrder({ user: admin, id: b.page.id, direction: "up" });
    const afterMoves = await prisma.page.findMany({
      where: { parentId: hub.page.id, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }],
      select: { id: true, sortOrder: true },
    });
    expect(afterMoves.map((row) => row.sortOrder)).toEqual([1, 2, 3]);
    expect(afterMoves[0]?.id).toBe(b.page.id);

    // Přesun prostřední položky do koše přečísluje zbývající sourozence souvisle na 1..2
    const middleId = afterMoves[1]?.id;
    expect(middleId).toBeTruthy();
    if (!middleId) {
      return;
    }
    const trashed = await trashPageWithChildren({ user: admin, id: middleId });
    expect(trashed.ok).toBe(true);
    const afterTrash = await prisma.page.findMany({
      where: { parentId: hub.page.id, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }],
      select: { id: true, sortOrder: true },
    });
    expect(afterTrash.map((row) => row.sortOrder)).toEqual([1, 2]);

    // Obnova z koše opět souvisle přečísluje na 1..3
    const restored = await restoreContentFromTrash({ user: admin, entityType: "PAGE", id: middleId });
    expect(restored.ok).toBe(true);
    const afterRestore = await prisma.page.findMany({
      where: { parentId: hub.page.id, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }],
      select: { id: true, sortOrder: true },
    });
    expect(afterRestore.map((row) => row.sortOrder)).toEqual([1, 2, 3]);

    // Změna parentId přečísluje zdrojového i cílového rodiče na 1..N
    const hub2 = await createPage({
      user: admin,
      title: "QA hierarchie normalizace hub 2",
      body: [{ type: "paragraph", content: [{ type: "text", text: "Hub 2", styles: {} }] }],
      groupIds: [],
      isHub: true,
    });
    expect(hub2.ok).toBe(true);
    if (!hub2.ok) {
      return;
    }
    await prisma.page.update({ where: { id: hub2.page.id }, data: { slug: `${PAGE_PREFIX}norm-hub-2` } });
    const reparented = await updatePage({ user: admin, id: a.page.id, parentId: hub2.page.id });
    expect(reparented.ok).toBe(true);
    const oldSiblings = await prisma.page.findMany({
      where: { parentId: hub.page.id, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }],
      select: { sortOrder: true },
    });
    const newSiblings = await prisma.page.findMany({
      where: { parentId: hub2.page.id, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }],
      select: { sortOrder: true },
    });
    expect(oldSiblings.map((row) => row.sortOrder)).toEqual([1, 2]);
    expect(newSiblings.map((row) => row.sortOrder)).toEqual([1]);
  });

  it("odmítne ruční záporný, nulový i nečíselný sortOrder při tvorbě i úpravě stránky", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    for (const invalidOrder of [-5, -1, 0, 1.5, "abc", null, ""]) {
      const created = await createPage({
        user: admin,
        title: "QA pořadí neplatné",
        body: [{ type: "paragraph", content: [{ type: "text", text: "Obsah", styles: {} }] }],
        groupIds: [],
        sortOrder: invalidOrder,
      });
      expect(created.ok).toBe(false);
      if (!created.ok) {
        expect(created.issue).toBe("invalid_sort_order");
      }
    }

    const valid = await createPage({
      user: admin,
      title: "QA pořadí validní",
      body: [{ type: "paragraph", content: [{ type: "text", text: "Obsah", styles: {} }] }],
      groupIds: [],
      sortOrder: 1,
    });
    expect(valid.ok).toBe(true);
    if (!valid.ok) {
      return;
    }
    await prisma.page.update({ where: { id: valid.page.id }, data: { slug: `${PAGE_PREFIX}valid-order` } });

    for (const invalidOrder of [-2, 0, 10000, 2.5, ""]) {
      const updated = await updatePage({
        user: admin,
        id: valid.page.id,
        sortOrder: invalidOrder,
      });
      expect(updated.ok).toBe(false);
      if (!updated.ok) {
        expect(updated.issue).toBe("invalid_sort_order");
      }
    }
  });

  it("při vyhledávání ve správě stránek zachová nadřazené rozcestníky a spočítá viditelné potomky", () => {
    const now = new Date("2026-12-30T10:00:00.000Z");
    const sample = [
      {
        id: "hub-1",
        title: "Firemní akce",
        slug: "firemni-akce",
        parentId: null,
        sortOrder: 1,
        isHub: true,
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
        archivedAt: null,
        deletedAt: null,
        childCount: 1,
      },
      {
        id: "hub-2",
        title: "Firemní akce (archiv)",
        slug: "firemni-akce-archiv",
        parentId: "hub-1",
        sortOrder: 1,
        isHub: false,
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
        archivedAt: null,
        deletedAt: null,
        childCount: 2,
      },
      {
        id: "leaf-1",
        title: "Firemní akce 2025",
        slug: "firemni-akce-2025",
        parentId: "hub-2",
        sortOrder: 1,
        isHub: false,
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
        archivedAt: null,
        deletedAt: null,
        childCount: 0,
      },
      {
        id: "leaf-2",
        title: "Firemní akce 2024",
        slug: "firemni-akce-2024",
        parentId: "hub-2",
        sortOrder: 2,
        isHub: false,
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
        archivedAt: null,
        deletedAt: null,
        childCount: 0,
      },
      {
        id: "other-root",
        title: "Benefity",
        slug: "benefity",
        parentId: null,
        sortOrder: 2,
        isHub: true,
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
        archivedAt: null,
        deletedAt: null,
        childCount: 0,
      },
    ];

    const kept = filterManagedPagesWithAncestors(sample, "2025");
    expect(kept.map((item) => item.id)).toEqual(["hub-1", "hub-2", "leaf-1"]);

    const arranged = arrangeManagedPages(kept, "poradi", false);
    expect(arranged.map((item) => ({ id: item.id, depth: item.depth, visibleChildCount: item.visibleChildCount }))).toEqual([
      { id: "hub-1", depth: 0, visibleChildCount: 1 },
      { id: "hub-2", depth: 1, visibleChildCount: 1 },
      { id: "leaf-1", depth: 2, visibleChildCount: 0 },
    ]);
  });

  it("nesmí prozradit název nedostupného rozcestníku a podstránku ukáže bez rodiče", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const reader = await requireIdentity("t2@intraweb.local");
    const location = await prisma.groupDefinition.findUnique({
      where: { category_code: { category: "location", code: "ZLIN_ZA_DVOREM" } },
    });
    if (!location) {
      throw new Error("Chybí skupina ZLIN_ZA_DVOREM.");
    }

    const hub = await prisma.page.create({
      data: {
        title: "QA tajný rozcestník Zlín",
        slug: `${PAGE_PREFIX}tajny-hub`,
        body: [{ type: "paragraph", content: [{ type: "text", text: "Hub", styles: {} }] }],
        status: "PUBLISHED",
        isHub: true,
        authorId: admin.id,
        publishedAt: new Date(),
        sortOrder: 10,
      },
    });
    const child = await prisma.page.create({
      data: {
        title: "QA veřejná podstránka",
        slug: `${PAGE_PREFIX}verejna-podstranka`,
        body: [{ type: "paragraph", content: [{ type: "text", text: "Child", styles: {} }] }],
        status: "PUBLISHED",
        authorId: admin.id,
        parentId: hub.id,
        publishedAt: new Date(),
        sortOrder: 20,
      },
    });
    await replaceAudience("PAGE", hub.id, [location.id]);

    const visible = await listReaderPages(reader);
    expect(visible.some((page) => page.id === hub.id)).toBe(false);
    expect(visible.some((page) => page.title === "QA tajný rozcestník Zlín")).toBe(false);
    const visibleChild = visible.find((page) => page.id === child.id);
    expect(visibleChild?.title).toBe("QA veřejná podstránka");

    const nav = pageNavChildren(
      visible.map((page) => ({
        id: page.id,
        slug: page.slug,
        title: page.title,
        parentId: page.parentId,
        sortOrder: page.sortOrder,
        isHub: page.isHub,
      })),
    );
    const serialized = JSON.stringify(nav);
    expect(serialized.includes("QA tajný rozcestník Zlín")).toBe(false);
    expect(nav.some((item) => item.label === "QA veřejná podstránka")).toBe(true);

    const sidebar = buildSidebarNav(
      reader,
      MODULE_KEYS,
      visible.map((page) => ({
        id: page.id,
        slug: page.slug,
        title: page.title,
        parentId: page.parentId,
        sortOrder: page.sortOrder,
        isHub: page.isHub,
      })),
    );
    expect(JSON.stringify(sidebar).includes("QA tajný rozcestník Zlín")).toBe(false);
  });
});

describe("automatická publishedAt a archivedAt", () => {
  it("udržuje datumy u článku, dokumentu, formuláře i stránky včetně hromadné archivace", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const category = await prisma.category.findFirst({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
    if (!category) {
      throw new Error("Chybí kategorie.");
    }

    const article = await prisma.article.create({
      data: {
        title: "QA lifecycle článek",
        slug: `${ARTICLE_PREFIX}1`,
        perex: "Perex",
        body: [{ type: "paragraph", content: [{ type: "text", text: "Obsah", styles: {} }] }],
        status: "DRAFT",
        categoryId: category.id,
        authorId: admin.id,
      },
    });
    const publishedArticle = await updateArticle({ user: admin, id: article.id, status: "PUBLISHED" });
    expect(publishedArticle.ok).toBe(true);
    if (publishedArticle.ok) {
      expect(publishedArticle.article.publishedAt).not.toBeNull();
      expect(publishedArticle.article.archivedAt).toBeNull();
    }
    const archivedArticle = await updateArticle({ user: admin, id: article.id, status: "ARCHIVED" });
    expect(archivedArticle.ok && archivedArticle.article.archivedAt).toBeTruthy();
    const draftArticle = await updateArticle({ user: admin, id: article.id, status: "DRAFT" });
    expect(draftArticle.ok && draftArticle.article.archivedAt).toBeNull();
    await updateArticle({ user: admin, id: article.id, status: "PUBLISHED" });
    const bulkArticle = await runBulkContentAction({
      user: admin,
      module: "articles",
      ids: [article.id],
      action: "archive",
    });
    expect(bulkArticle.updated).toBe(1);
    const articleAfterBulk = await prisma.article.findUnique({ where: { id: article.id } });
    expect(articleAfterBulk?.status).toBe("ARCHIVED");
    expect(articleAfterBulk?.archivedAt).not.toBeNull();

    const bytes = new TextEncoder().encode("QA lifecycle dokument");
    const storagePath = buildStorageFileName(".txt");
    await saveUploadBytes(storagePath, bytes);
    const document = await prisma.document.create({
      data: {
        title: `${DOCUMENT_PREFIX}1`,
        description: "Test",
        categoryId: category.id,
        fileName: "qa-lifecycle.txt",
        mimeType: "text/plain",
        byteSize: bytes.byteLength,
        storagePath,
        checksumSha256: sha256Hex(bytes),
        status: "DRAFT",
        uploadedById: admin.id,
      },
    });
    const publishedDocument = await updateDocument({ user: admin, id: document.id, status: "PUBLISHED" });
    expect(publishedDocument.ok && publishedDocument.document.publishedAt).toBeTruthy();
    const archivedDocument = await updateDocument({ user: admin, id: document.id, status: "ARCHIVED" });
    expect(archivedDocument.ok && archivedDocument.document.archivedAt).toBeTruthy();
    const draftDocument = await updateDocument({ user: admin, id: document.id, status: "DRAFT" });
    expect(draftDocument.ok && draftDocument.document.archivedAt).toBeNull();
    await updateDocument({ user: admin, id: document.id, status: "PUBLISHED" });
    const bulkDocument = await runBulkContentAction({
      user: admin,
      module: "documents",
      ids: [document.id],
      action: "archive",
    });
    expect(bulkDocument.updated).toBe(1);
    const documentAfterBulk = await prisma.document.findUnique({ where: { id: document.id } });
    expect(documentAfterBulk?.archivedAt).not.toBeNull();

    const form = await prisma.formDefinition.create({
      data: {
        title: "QA lifecycle formulář",
        slug: `${FORM_PREFIX}1`,
        body: { blocks: [], fields: [] },
        status: "DRAFT",
        authorId: admin.id,
      },
    });
    const publishedForm = await updateForm({ user: admin, id: form.id, status: "PUBLISHED" });
    expect(publishedForm.ok && publishedForm.form.publishedAt).toBeTruthy();
    const archivedForm = await updateForm({ user: admin, id: form.id, status: "ARCHIVED" });
    expect(archivedForm.ok && archivedForm.form.archivedAt).toBeTruthy();
    const draftForm = await updateForm({ user: admin, id: form.id, status: "DRAFT" });
    expect(draftForm.ok && draftForm.form.archivedAt).toBeNull();

    const page = await createPage({
      user: admin,
      title: "QA lifecycle stránka",
      body: [{ type: "paragraph", content: [{ type: "text", text: "Stránka", styles: {} }] }],
      groupIds: [],
    });
    expect(page.ok).toBe(true);
    if (!page.ok) {
      return;
    }
    await prisma.page.update({ where: { id: page.page.id }, data: { slug: `${PAGE_PREFIX}lifecycle` } });
    const publishedPage = await updatePage({ user: admin, id: page.page.id, status: "PUBLISHED" });
    expect(publishedPage.ok && publishedPage.page.publishedAt).toBeTruthy();
    const archivedPage = await updatePage({ user: admin, id: page.page.id, status: "ARCHIVED" });
    expect(archivedPage.ok && archivedPage.page.archivedAt).toBeTruthy();
    const draftPage = await updatePage({ user: admin, id: page.page.id, status: "DRAFT" });
    expect(draftPage.ok && draftPage.page.archivedAt).toBeNull();
    await updatePage({ user: admin, id: page.page.id, status: "PUBLISHED" });
    const bulkPage = await runBulkContentAction({
      user: admin,
      module: "pages",
      ids: [page.page.id],
      action: "archive",
    });
    expect(bulkPage.updated).toBe(1);
    const pageAfterBulk = await prisma.page.findUnique({ where: { id: page.page.id } });
    expect(pageAfterBulk?.archivedAt).not.toBeNull();
  });
});
