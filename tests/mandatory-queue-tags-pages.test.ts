import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { listPendingMandatoryArticles } from "@/features/news/mandatory-service";
import { listManagedPages, listReaderPages, getReaderPageBySlug } from "@/features/pages/page-service";
import { moveContentToTrash } from "@/features/admin/trash-service";
import { createGlobalTag, deleteOrphanTagsBySlugs } from "@/lib/tag-store";
import { reindexArticle } from "@/lib/rag/index-item";
import { searchRagChunks } from "@/lib/rag/search";
import { searchPortal } from "@/lib/search";
import { buildSidebarNav } from "@/lib/navigation";
import { MODULE_KEYS } from "@/lib/module-keys";
import { snoozeStorageKey } from "@/lib/mandatory-snooze";
import { pendingMandatoryBannerAction, pendingMandatoryBannerLabel } from "@/lib/mandatory-open";
import { POST as readReceiptRoute } from "@/app/api/v1/articles/[id]/read-receipt/route";
import { GET as listTagsRoute } from "@/app/api/v1/tags/route";
import { DELETE as deleteTagRoute } from "@/app/api/v1/tags/[id]/route";
import { DELETE as deletePageRoute } from "@/app/api/v1/pages/[id]/route";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const TEST_TAG_SLUG = "qa-smazani-stitku";
const TEST_PAGE_SLUG = "qa-smazani-stranky";
const TEST_MANDATORY_PREFIX = "qa-povinna-fronta-";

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
  const article = await prisma.article.findUnique({ where: { slug: "c0-bez-cileni" } });
  const tag = await prisma.tag.findUnique({ where: { slug: TEST_TAG_SLUG } });
  if (article && tag) {
    await prisma.articleTag.deleteMany({ where: { articleId: article.id, tagId: tag.id } });
    await reindexArticle(article.id);
  }
  await deleteOrphanTagsBySlugs([TEST_TAG_SLUG, "alfa", "beta", "dva", "ctyri"]);

  const page = await prisma.page.findUnique({ where: { slug: TEST_PAGE_SLUG } });
  if (page) {
    await prisma.contentAudience.deleteMany({ where: { entityType: "PAGE", entityId: page.id } });
    await prisma.page.delete({ where: { id: page.id } });
  }

  const mandatory = await prisma.article.findMany({
    where: { slug: { startsWith: TEST_MANDATORY_PREFIX } },
    select: { id: true },
  });
  const mandatoryIds = mandatory.map((article) => article.id);
  if (mandatoryIds.length > 0) {
    await prisma.documentChunk.deleteMany({ where: { articleId: { in: mandatoryIds } } });
    await prisma.readReceipt.deleteMany({ where: { articleId: { in: mandatoryIds } } });
    await prisma.articleTag.deleteMany({ where: { articleId: { in: mandatoryIds } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "ARTICLE", entityId: { in: mandatoryIds } } });
    await prisma.article.deleteMany({ where: { id: { in: mandatoryIds } } });
  }
}

afterEach(async () => {
  authState.user = null;
  await cleanupQaFixtures();
});

describe("fronta povinného čtení", () => {
  it("klíč odkladu je oddělený podle uživatele, článku a verze", () => {
    expect(snoozeStorageKey("u1", "a1", 1)).toBe("intraweb-mandatory-snooze:u1:a1:1");
    expect(snoozeStorageKey("u1", "a2", 1)).not.toBe(snoozeStorageKey("u1", "a1", 1));
    expect(snoozeStorageKey("u2", "a1", 1)).not.toBe(snoozeStorageKey("u1", "a1", 1));
    expect(snoozeStorageKey("u1", "a1", 2)).not.toBe(snoozeStorageKey("u1", "a1", 1));
  });

  it("banner u více zpráv používá souhrnný text a tlačítko Zobrazit a potvrdit", () => {
    expect(pendingMandatoryBannerLabel(3, "C4")).toBe("Máte 3 nepřečtené povinné zprávy");
    expect(pendingMandatoryBannerAction(3)).toBe("Zobrazit a potvrdit");
    expect(pendingMandatoryBannerAction(1)).toBe("Přečíst a potvrdit");
  });

  it("potvrzení starší povinné zprávy ponechá ostatní nepřečtené", async () => {
    const reader = await requireIdentity("t1@intraweb.local");
    const admin = await requireIdentity("t5@intraweb.local");
    const category = await prisma.category.findFirst({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
    if (!category) {
      throw new Error("Chybí kategorie.");
    }

    const created: Array<{ id: string; slug: string; version: number }> = [];
    for (const [index, title] of ["Starší povinná QA", "Prostřední povinná QA", "Nejnovější povinná QA"].entries()) {
      created.push(
        await prisma.article.create({
          data: {
            title,
            slug: `${TEST_MANDATORY_PREFIX}${index + 1}`,
            perex: "Testovací povinná zpráva fronty.",
            body: [{ type: "paragraph", content: [{ type: "text", text: "Obsah povinné zprávy.", styles: {} }] }],
            status: "PUBLISHED",
            isMandatory: true,
            publishedAt: new Date(`2026-01-0${index + 1}T08:00:00.000Z`),
            categoryId: category.id,
            authorId: admin.id,
          },
        }),
      );
    }
    const oldest = created[0];
    const others = created.slice(1);
    if (!oldest) {
      throw new Error("Nepodařilo se založit testovací povinné zprávy.");
    }

    const pendingBefore = await listPendingMandatoryArticles(reader);
    expect(pendingBefore.some((article) => article.id === oldest.id)).toBe(true);
    expect(pendingBefore.filter((article) => article.slug.startsWith(TEST_MANDATORY_PREFIX))).toHaveLength(3);

    authState.user = reader;
    const confirmed = await readReceiptRoute(new Request(`http://localhost:3001/api/v1/articles/${oldest.id}/read-receipt`, { method: "POST" }), {
      params: Promise.resolve({ id: oldest.id }),
    });
    expect(confirmed.status).toBe(200);

    const pendingAfter = await listPendingMandatoryArticles(reader);
    expect(pendingAfter.some((article) => article.id === oldest.id)).toBe(false);
    for (const article of others) {
      expect(pendingAfter.some((item) => item.id === article.id)).toBe(true);
    }
  });
});

describe("smazání štítku", () => {
  it("smaže štítek z DB, API i RAG filtru pro jiného uživatele", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const reader = await requireIdentity("t1@intraweb.local");
    const article = await prisma.article.findUnique({ where: { slug: "c0-bez-cileni" } });
    if (!article) {
      throw new Error("Chybí článek C0.");
    }

    const created = await createGlobalTag({ name: TEST_TAG_SLUG, actorId: admin.id });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    await prisma.articleTag.create({
      data: { articleId: article.id, tagId: created.tag.id },
    });
    await reindexArticle(article.id);

    const chunksBefore = await prisma.$queryRaw<Array<{ metadata: { tagSlugs?: string[] } }>>`
      SELECT metadata FROM "DocumentChunk" WHERE "articleId" = ${article.id}::uuid
    `;
    expect(chunksBefore.some((chunk) => chunk.metadata.tagSlugs?.includes(TEST_TAG_SLUG))).toBe(true);

    authState.user = admin;
    const deleted = await deleteTagRoute(new Request(`http://localhost:3001/api/v1/tags/${created.tag.id}`, { method: "DELETE" }), {
      params: Promise.resolve({ id: created.tag.id }),
    });
    expect(deleted.status).toBe(200);
    expect(await prisma.tag.findUnique({ where: { id: created.tag.id } })).toBeNull();
    expect(await prisma.articleTag.findFirst({ where: { tagId: created.tag.id } })).toBeNull();

    const chunksAfter = await prisma.$queryRaw<Array<{ metadata: { tagSlugs?: string[]; tagNames?: string[] } }>>`
      SELECT metadata FROM "DocumentChunk" WHERE "articleId" = ${article.id}::uuid
    `;
    expect(chunksAfter.every((chunk) => !(chunk.metadata.tagSlugs ?? []).includes(TEST_TAG_SLUG))).toBe(true);

    authState.user = reader;
    const listed = await listTagsRoute(new Request("http://localhost:3001/api/v1/tags"));
    expect(listed.status).toBe(200);
    expect(listed.headers.get("Cache-Control")).toBe("private, no-store");
    const listedBody = (await listed.json()) as { data: Array<{ slug: string }> };
    expect(listedBody.data.some((tag) => tag.slug === TEST_TAG_SLUG)).toBe(false);

    const searchHits = await searchPortal({ user: reader, query: TEST_TAG_SLUG, enabledModules: [...MODULE_KEYS] });
    expect(searchHits.some((hit) => hit.group === "Štítky" && hit.href.includes(TEST_TAG_SLUG))).toBe(false);

    const ragHits = await searchRagChunks({ user: reader, query: TEST_TAG_SLUG, tagSlugs: [TEST_TAG_SLUG] });
    expect(ragHits.some((hit) => hit.title.includes("C0"))).toBe(false);
  });
});

describe("odstranění stránky", () => {
  it("stránka v koši zmizí z [Vše], /stranky i ze sidebaru", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const reader = await requireIdentity("t1@intraweb.local");
    const page = await prisma.page.create({
      data: {
        title: "QA smazání stránky",
        slug: TEST_PAGE_SLUG,
        body: [{ type: "paragraph", content: [{ type: "text", text: "Testovací stránka.", styles: {} }] }],
        status: "PUBLISHED",
        authorId: admin.id,
        publishedAt: new Date(),
      },
    });

    expect((await listManagedPages(admin)).some((item) => item.id === page.id)).toBe(true);
    expect((await listReaderPages(reader)).some((item) => item.id === page.id)).toBe(true);
    expect(await getReaderPageBySlug(reader, TEST_PAGE_SLUG)).not.toBeNull();

    authState.user = admin;
    const deleted = await deletePageRoute(new Request(`http://localhost:3001/api/v1/pages/${page.id}`, { method: "DELETE" }), {
      params: Promise.resolve({ id: page.id }),
    });
    expect(deleted.status).toBe(200);

    const stored = await prisma.page.findUnique({ where: { id: page.id } });
    expect(stored?.deletedAt).not.toBeNull();
    expect((await listManagedPages(admin)).some((item) => item.id === page.id)).toBe(false);
    expect((await listManagedPages(admin, { trash: true })).some((item) => item.id === page.id)).toBe(true);
    expect((await listReaderPages(reader)).some((item) => item.id === page.id)).toBe(false);
    expect(await getReaderPageBySlug(reader, TEST_PAGE_SLUG)).toBeNull();

    const nav = buildSidebarNav(
      reader,
      MODULE_KEYS,
      (await listReaderPages(reader)).map((item) => ({ id: item.id, slug: item.slug, title: item.title })),
    );
    const pageChildren = nav.find((item) => item.id === "pages")?.children ?? [];
    expect(pageChildren.some((item) => item.href === `/stranky/${TEST_PAGE_SLUG}`)).toBe(false);

    const trashed = await moveContentToTrash({ user: admin, entityType: "PAGE", id: page.id });
    expect(trashed.ok).toBe(false);
  });
});
