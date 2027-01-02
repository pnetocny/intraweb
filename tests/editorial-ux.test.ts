import "dotenv/config";
import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { TEST_USERS } from "@/lib/test-fixtures";
import { canAccessManagement, buildSidebarNav } from "@/lib/navigation";
import { MODULE_KEYS } from "@/lib/module-keys";
import { canPublishArticle, hasEditorPermission } from "@/lib/permissions";
import { contentStatusLabel, originalStatusHint } from "@/lib/content-status";
import { createCategory, deleteCategory, listManagedCategories } from "@/features/taxonomy/category-service";
import { runBulkContentAction } from "@/features/admin/bulk-content";

const CATEGORY_NAME_PREFIX = "Editorial UX";
const PAGE_SLUG_PREFIX = "editorial-ux-";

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

async function cleanup(): Promise<void> {
  const article = await prisma.article.findUnique({ where: { slug: "c0-bez-cileni" } });
  const fallback = await prisma.category.findFirst({
    where: { name: { not: { startsWith: CATEGORY_NAME_PREFIX } } },
    orderBy: { sortOrder: "asc" },
  });
  if (article && fallback && article.categoryId && article.categoryId !== fallback.id) {
    const current = await prisma.category.findUnique({ where: { id: article.categoryId } });
    if (current?.name.startsWith(CATEGORY_NAME_PREFIX)) {
      await prisma.article.update({
        where: { id: article.id },
        data: { categoryId: fallback.id },
      });
    }
  }

  const categories = await prisma.category.findMany({
    where: { name: { startsWith: CATEGORY_NAME_PREFIX } },
    select: { id: true },
  });
  const categoryIds = categories.map((row) => row.id);
  if (categoryIds.length > 0 && fallback) {
    await prisma.article.updateMany({
      where: { categoryId: { in: categoryIds } },
      data: { categoryId: fallback.id },
    });
    await prisma.document.updateMany({
      where: { categoryId: { in: categoryIds } },
      data: { categoryId: fallback.id },
    });
    await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
  }

  const pages = await prisma.page.findMany({
    where: { slug: { startsWith: PAGE_SLUG_PREFIX } },
    select: { id: true },
  });
  const pageIds = pages.map((page) => page.id);
  if (pageIds.length > 0) {
    await prisma.contentAudience.deleteMany({ where: { entityType: "PAGE", entityId: { in: pageIds } } });
    await prisma.page.deleteMany({ where: { id: { in: pageIds } } });
  }
}

afterEach(async () => {
  await cleanup();
});

describe("české stavy obsahu", () => {
  it("lokalizuje stavy a v koši ukáže původní stav", () => {
    expect(contentStatusLabel("PUBLISHED")).toBe("Publikováno");
    expect(contentStatusLabel("DRAFT")).toBe("Koncept");
    expect(contentStatusLabel("ARCHIVED")).toBe("Archivováno");
    expect(originalStatusHint("PUBLISHED")).toBe("původně Publikováno");
    expect(originalStatusHint("DRAFT")).toBe("původně Koncept");
  });
});

describe("EditorPermission a správa stránek", () => {
  it("T4 bez news.canPublish nesmí publikovat a bez pages oprávnění nesmí do /sprava/stranky", async () => {
    expect(canPublishArticle(TEST_USERS.T4, "news")).toBe(false);
    expect(hasEditorPermission(TEST_USERS.T4, "pages", "canView")).toBe(false);
    expect(canAccessManagement(TEST_USERS.T4, "pages", MODULE_KEYS)).toBe(false);
    expect(canAccessManagement(TEST_USERS.T4, "news", MODULE_KEYS)).toBe(true);
    expect(canAccessManagement(TEST_USERS.T5, "pages", MODULE_KEYS)).toBe(true);

    const t4Nav = buildSidebarNav(TEST_USERS.T4, MODULE_KEYS);
    const t4Management = t4Nav.find((item) => item.id === "management")?.children ?? [];
    expect(t4Management.some((item) => item.href === "/sprava/aktuality")).toBe(true);
    expect(t4Management.some((item) => item.href === "/sprava/stranky")).toBe(false);
    expect(t4Management.some((item) => item.href === "/sprava/stitky")).toBe(true);

    const t5Nav = buildSidebarNav(TEST_USERS.T5, MODULE_KEYS);
    const t5Management = t5Nav.find((item) => item.id === "management")?.children ?? [];
    expect(t5Management.some((item) => item.href === "/sprava/stranky")).toBe(true);
    expect(t5Management.some((item) => item.href === "/sprava/kategorie")).toBe(true);
    expect(t5Management.some((item) => item.href === "/sprava/stitky")).toBe(true);

    const editor = await requireIdentity("t4@intraweb.local");
    expect(canPublishArticle(editor, "news")).toBe(false);
    expect(hasEditorPermission(editor, "news", "canView")).toBe(true);
    expect(hasEditorPermission(editor, "news", "canCreate")).toBe(true);
    expect(hasEditorPermission(editor, "news", "canEdit")).toBe(true);
    expect(hasEditorPermission(editor, "pages", "canView")).toBe(false);
    expect(hasEditorPermission(editor, "documents", "canView")).toBe(false);
    expect(canAccessManagement(editor, "pages", MODULE_KEYS)).toBe(false);
  });
});

describe("Category CRUD a přesun obsahu", () => {
  it("založí kategorii, přesune obsah a smaže ji", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const created = await createCategory({
      user: admin,
      name: "Editorial UX Kategorie",
      description: "Dočasná kategorie pro test přesunu.",
      colorToken: "accent",
      sortOrder: 999,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    expect(created.category.slug.length).toBeGreaterThan(0);
    expect(created.category.colorToken).toBe("accent");

    const target = await createCategory({
      user: admin,
      name: "Editorial UX Cil",
      colorToken: "primary",
      sortOrder: 1000,
    });
    expect(target.ok).toBe(true);
    if (!target.ok) {
      return;
    }

    const article = await prisma.article.findUnique({ where: { slug: "c0-bez-cileni" } });
    if (!article) {
      throw new Error("Chybí článek C0.");
    }
    const originalCategoryId = article.categoryId;
    await prisma.article.update({
      where: { id: article.id },
      data: { categoryId: created.category.id },
    });

    const blocked = await deleteCategory({ user: admin, id: created.category.id });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.issue).toBe("move_required");
    }

    const moved = await deleteCategory({
      user: admin,
      id: created.category.id,
      moveToCategoryId: target.category.id,
    });
    expect(moved.ok).toBe(true);
    const relocated = await prisma.article.findUnique({ where: { id: article.id } });
    expect(relocated?.categoryId).toBe(target.category.id);

    await prisma.article.update({
      where: { id: article.id },
      data: { categoryId: originalCategoryId },
    });
    await deleteCategory({ user: admin, id: target.category.id });
    const listed = await listManagedCategories();
    expect(listed.some((row) => row.id === created.category.id)).toBe(false);
  });
});

describe("hromadné akce stránek", () => {
  it("archivuje a přesune stránku do koše", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const page = await prisma.page.create({
      data: {
        title: "Editorial UX stránka",
        slug: `${PAGE_SLUG_PREFIX}stranka`,
        body: [{ type: "paragraph", content: [{ type: "text", text: "Test", styles: {} }] }],
        status: "PUBLISHED",
        authorId: admin.id,
        publishedAt: new Date(),
      },
    });
    const archived = await runBulkContentAction({
      user: admin,
      module: "pages",
      ids: [page.id],
      action: "archive",
    });
    expect(archived.updated).toBe(1);
    const afterArchive = await prisma.page.findUnique({ where: { id: page.id } });
    expect(afterArchive?.status).toBe("ARCHIVED");

    const trashed = await runBulkContentAction({
      user: admin,
      module: "pages",
      ids: [page.id],
      action: "trash",
    });
    expect(trashed.updated).toBe(1);
    const afterTrash = await prisma.page.findUnique({ where: { id: page.id } });
    expect(afterTrash?.deletedAt).not.toBeNull();
    expect(contentStatusLabel(afterTrash?.status ?? "")).toBe("Archivováno");
    expect(originalStatusHint(afterTrash?.status ?? "")).toBe("původně Archivováno");
  });
});
