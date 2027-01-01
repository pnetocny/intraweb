import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import {
  sanitizeBlockNoteContent,
  validateBlockNoteContent,
  type BlockNoteBlock,
} from "@/lib/blocknote-content";
import {
  formatTagGroupsSummary,
  matchesDocumentTagGroups,
  parseDocumentListProps,
  resolveEffectiveTagGroups,
  sanitizeDocumentListProps,
  serializeDocumentListTagGroups,
  type DocumentListTagGroup,
} from "@/lib/document-list-block";
import { extractPageOutline } from "@/features/pages/page-outline";
import { extractPageText } from "@/lib/rag/extract";
import {
  buildDocumentTagFilterWhere,
  getDocumentForDownload,
  resolveDocumentListBlock,
  resolveDocumentListsForBody,
} from "@/features/documents/document-service";
import { GET as documentsRoute } from "@/app/api/v1/documents/route";
import { buildStorageFileName, deleteStoredFile, saveUploadBytes, sha256Hex } from "@/lib/uploads";
import { deleteOrphanTagsBySlugs, replaceDocumentTags } from "@/lib/tag-store";
import { replaceAudience } from "@/lib/audience";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const TEST_PREFIX = "doclist-block-test-";
const TEST_TAG_A = "doclist-test-a";
const TEST_TAG_B = "doclist-test-b";
const TEST_TAG_C = "doclist-test-c";

async function requireIdentity(email: string): Promise<CurrentUser> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    throw new Error(`Chybí seed identita ${email}. Spusťte prisma db seed.`);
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

async function createFixtureDocument(input: {
  uploadedById: string;
  categoryId: string;
  title: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  deletedAt?: Date | null;
  publishedAt?: Date | null;
  updatedAt?: Date;
  tags?: string[];
  groupIds?: string[];
}) {
  const bytes = new TextEncoder().encode(`Obsah testovacího dokumentu ${input.title}\n`);
  const storagePath = buildStorageFileName(".txt");
  await saveUploadBytes(storagePath, bytes);
  const document = await prisma.document.create({
    data: {
      title: input.title,
      description: "Testovací popis",
      categoryId: input.categoryId,
      fileName: "test.txt",
      mimeType: "text/plain",
      byteSize: bytes.byteLength,
      storagePath,
      checksumSha256: sha256Hex(bytes),
      status: input.status,
      publishedAt: input.publishedAt ?? (input.status === "PUBLISHED" ? new Date() : null),
      archivedAt: input.status === "ARCHIVED" ? new Date() : null,
      deletedAt: input.deletedAt ?? null,
      uploadedById: input.uploadedById,
    },
  });
  if (input.updatedAt) {
    await prisma.$executeRaw`UPDATE "Document" SET "updatedAt" = ${input.updatedAt} WHERE "id" = ${document.id}::uuid`;
  }
  if (input.tags && input.tags.length > 0) {
    const tagged = await replaceDocumentTags(document.id, input.tags);
    if (!tagged.ok) {
      throw new Error("Nepodařilo se nastavit testovací štítky.");
    }
  }
  if (input.groupIds && input.groupIds.length > 0) {
    await replaceAudience("DOCUMENT", document.id, input.groupIds);
  }
  return document;
}

async function cleanupFixtures() {
  const docs = await prisma.document.findMany({
    where: { title: { startsWith: TEST_PREFIX } },
    select: { id: true, storagePath: true },
  });
  const docIds = docs.map((doc) => doc.id);
  if (docIds.length > 0) {
    await prisma.documentChunk.deleteMany({ where: { documentId: { in: docIds } } });
    await prisma.documentTag.deleteMany({ where: { documentId: { in: docIds } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "DOCUMENT", entityId: { in: docIds } } });
    await prisma.document.deleteMany({ where: { id: { in: docIds } } });
    for (const doc of docs) {
      await deleteStoredFile(doc.storagePath);
    }
  }

  const pages = await prisma.page.findMany({
    where: { title: { startsWith: TEST_PREFIX } },
    select: { id: true },
  });
  const pageIds = pages.map((page) => page.id);
  if (pageIds.length > 0) {
    await prisma.contentAudience.deleteMany({ where: { entityType: "PAGE", entityId: { in: pageIds } } });
    await prisma.page.deleteMany({ where: { id: { in: pageIds } } });
  }

  await deleteOrphanTagsBySlugs([TEST_TAG_A, TEST_TAG_B, TEST_TAG_C]);
  await prisma.moduleConfig.update({ where: { moduleKey: "documents" }, data: { enabled: true } });
}

afterEach(async () => {
  authState.user = null;
  await cleanupFixtures();
});

describe("validace a sanitizace bloku documentList včetně CNF tagGroupsJson v blocknote-content.ts", () => {
  const validCategoryId = "11111111-1111-4111-8111-111111111111";

  it("zachová platný blok documentList (včetně tagGroupsJson i zpětné kompatibility tagSlug)", () => {
    const groups: DocumentListTagGroup[] = [{ tagSlugs: ["a", "b"] }, { tagSlugs: ["c"] }];
    const serialized = serializeDocumentListTagGroups(groups);

    const blocks: BlockNoteBlock[] = [
      {
        id: "blk-1",
        type: "documentList",
        props: {
          title: "Aktuální směrnice",
          categoryId: validCategoryId,
          tagSlug: "",
          tagGroupsJson: serialized,
          sortBy: "updated_desc",
          limit: 25,
          showArchived: true,
        },
      },
      {
        id: "blk-legacy",
        type: "documentList",
        props: {
          title: "Starší formát",
          categoryId: "",
          tagSlug: "bozp-skoleni",
          tagGroupsJson: "",
          sortBy: "title_asc",
          limit: 10,
          showArchived: false,
        },
      },
    ];

    expect(validateBlockNoteContent(blocks)).toEqual({ ok: true });
    const sanitized = sanitizeBlockNoteContent(blocks);
    expect(sanitized.changed).toBe(false);
    expect(sanitized.blocks[0]?.props?.tagGroupsJson).toBe(serialized);
    expect(resolveEffectiveTagGroups({ tagSlug: "bozp-skoleni", tagGroupsJson: "" })).toEqual([
      { tagSlugs: ["bozp-skoleni"] },
    ]);
  });

  it("odmítne neplatné limit, sortBy, >5 skupin, >10 štítků a poškozený JSON; sanitizér je očistí/ořízne", () => {
    const invalidCases: BlockNoteBlock[][] = [
      [{ type: "documentList", props: { limit: 0, sortBy: "title_asc" } }],
      [{ type: "documentList", props: { limit: 101, sortBy: "title_asc" } }],
      [{ type: "documentList", props: { limit: 10, sortBy: "random_desc" } }],
      [{ type: "documentList", props: { categoryId: "not-a-uuid", limit: 10, sortBy: "title_asc" } }],
      [{ type: "documentList", props: { tagGroupsJson: "{poskozeny json" } }],
      [{ type: "documentList", props: { tagGroupsJson: JSON.stringify([{ tagSlugs: [] }]) } }],
      [{ type: "documentList", props: { tagGroupsJson: JSON.stringify([{ tagSlugs: ["a", "a"] }]) } }],
      [
        {
          type: "documentList",
          props: {
            // 6 skupin > limit 5
            tagGroupsJson: JSON.stringify([
              { tagSlugs: ["t1"] },
              { tagSlugs: ["t2"] },
              { tagSlugs: ["t3"] },
              { tagSlugs: ["t4"] },
              { tagSlugs: ["t5"] },
              { tagSlugs: ["t6"] },
            ]),
          },
        },
      ],
      [
        {
          type: "documentList",
          props: {
            // 11 štítků > limit 10
            tagGroupsJson: JSON.stringify([
              { tagSlugs: ["t1", "t2", "t3", "t4", "t5", "t6"] },
              { tagSlugs: ["t7", "t8", "t9", "t10", "t11"] },
            ]),
          },
        },
      ],
    ];

    for (const badBlocks of invalidCases) {
      expect(validateBlockNoteContent(badBlocks).ok).toBe(false);
    }

    const messyBlocks: BlockNoteBlock[] = [
      {
        type: "documentList",
        props: {
          title: "Směrnice",
          categoryId: "not-a-uuid",
          tagSlug: "BAD TAG!",
          tagGroupsJson: JSON.stringify([
            { tagSlugs: ["a", "a", "BAD!", "b"] },
            { tagSlugs: [] },
            { tagSlugs: ["c"] },
            { tagSlugs: ["d", "e", "f"] },
            { tagSlugs: ["g", "h", "i"] },
            { tagSlugs: ["j", "k", "l"] }, // ořízne na max 10 štítků a 5 skupin
            { tagSlugs: ["m"] },
          ]),
          sortBy: "unknown_sort",
          limit: 999,
          showArchived: "yes",
          injectedEvil: "<script>alert(1)</script>",
        },
      },
    ];

    const sanitized = sanitizeBlockNoteContent(messyBlocks);
    expect(sanitized.changed).toBe(true);
    expect(sanitized.blocks[0]?.props).toEqual({
      title: "Směrnice",
      categoryId: "",
      tagSlug: "",
      tagGroupsJson: JSON.stringify([
        { tagSlugs: ["a", "b"] },
        { tagSlugs: ["c"] },
        { tagSlugs: ["d", "e", "f"] },
        { tagSlugs: ["g", "h", "i"] },
        { tagSlugs: ["j"] },
      ]),
      sortBy: "title_asc",
      limit: 50,
      showArchived: false,
    });
    expect(validateBlockNoteContent(sanitized.blocks)).toEqual({ ok: true });

    // Poškozený JSON se očistí na prázdný řetězec
    const brokenSanitized = sanitizeDocumentListProps({
      tagGroupsJson: "{broken",
      limit: -5,
      sortBy: "x",
    });
    expect(brokenSanitized.props).toEqual(
      parseDocumentListProps({ tagGroupsJson: "{broken", limit: -5, sortBy: "x" }),
    );
    expect(brokenSanitized.props.tagGroupsJson).toBe("");
  });

  it("vytvoří lidsky čitelný český CNF náhled se závorkami i typovaný Prisma where výraz", () => {
    const names = new Map([
      ["a", "A"],
      ["b", "B"],
      ["c", "C"],
    ]);

    const cnfGroups: DocumentListTagGroup[] = [{ tagSlugs: ["a", "b"] }, { tagSlugs: ["c"] }];
    expect(formatTagGroupsSummary(cnfGroups, names)).toBe(
      "Zobrazí dokumenty se štítky (A nebo B) a současně (C).",
    );
    expect(buildDocumentTagFilterWhere(cnfGroups)).toEqual({
      AND: [
        {
          OR: [
            { tags: { some: { tag: { slug: "a" } } } },
            { tags: { some: { tag: { slug: "b" } } } },
          ],
        },
        {
          OR: [{ tags: { some: { tag: { slug: "c" } } } }],
        },
      ],
    });
    expect(matchesDocumentTagGroups(new Set(["a", "c"]), cnfGroups)).toBe(true);
    expect(matchesDocumentTagGroups(new Set(["b", "c"]), cnfGroups)).toBe(true);
    expect(matchesDocumentTagGroups(new Set(["a", "b"]), cnfGroups)).toBe(false);
    expect(matchesDocumentTagGroups(new Set(["c"]), cnfGroups)).toBe(false);
  });
});

describe("RAG extrakce a osnova stránky s blokem documentList", () => {
  it("extractPageText zahrne pouze nadpis documentList bez chyb a bez textů příloh", () => {
    const body: BlockNoteBlock[] = [
      {
        type: "heading",
        props: { level: 2 },
        content: [{ type: "text", text: "Úvodní kapitola", styles: {} }],
      },
      {
        type: "documentList",
        props: {
          title: "Aktuální směrnice BOZP",
          categoryId: "",
          tagSlug: "",
          tagGroupsJson: JSON.stringify([{ tagSlugs: ["bozp", "hr"] }]),
          sortBy: "title_asc",
          limit: 20,
          showArchived: false,
        },
      },
      {
        type: "documentList",
        props: {
          title: "",
          categoryId: "",
          tagSlug: "",
          tagGroupsJson: "",
          sortBy: "updated_desc",
          limit: 10,
          showArchived: true,
        },
      },
      {
        type: "paragraph",
        content: [{ type: "text", text: "Další informace na stránce.", styles: {} }],
      },
    ];

    const extracted = extractPageText({
      title: "Firemní předpisy",
      body,
    });

    expect(extracted).toContain("Firemní předpisy");
    expect(extracted).toContain("## Úvodní kapitola");
    expect(extracted).toContain("Aktuální směrnice BOZP");
    expect(extracted).toContain("Další informace na stránce.");

    const outline = extractPageOutline(body);
    expect(outline).toEqual([
      { id: "uvodni-kapitola", text: "Úvodní kapitola", level: 2 },
    ]);
  });
});

describe("serverový resolver documentList — CNF kombinace štítků, ABAC, archiv a ModuleConfig", () => {
  it("vyhodnotí (A nebo B) a současně C, A a současně B, A nebo B, skryje DRAFT/koš a vynutí ABAC i vypnutý modul", async () => {
    const admin = await requireIdentity("t5@intraweb.local");
    const t1 = await requireIdentity("t1@intraweb.local");
    const t3 = await requireIdentity("t3@intraweb.local");

    const categories = await prisma.category.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      take: 2,
    });
    if (categories.length < 2) {
      throw new Error("Pro test jsou potřeba alespoň 2 aktivní kategorie.");
    }
    const catA = categories[0]!;
    const catB = categories[1]!;

    const didGroup = await prisma.groupDefinition.findFirstOrThrow({ where: { code: "DID" } });
    const zlinGroup = await prisma.groupDefinition.findFirstOrThrow({ where: { code: "ZLIN_ZA_DVOREM" } });

    const docOnlyA = await createFixtureDocument({
      uploadedById: admin.id,
      categoryId: catA.id,
      title: `${TEST_PREFIX}1-Jen-A`,
      status: "PUBLISHED",
      publishedAt: new Date("2026-01-05T10:00:00Z"),
      updatedAt: new Date("2026-01-05T10:00:00Z"),
      tags: [TEST_TAG_A],
    });
    const docAB = await createFixtureDocument({
      uploadedById: admin.id,
      categoryId: catA.id,
      title: `${TEST_PREFIX}2-A-i-B`,
      status: "PUBLISHED",
      publishedAt: new Date("2026-01-10T10:00:00Z"),
      updatedAt: new Date("2026-03-01T10:00:00Z"),
      tags: [TEST_TAG_A, TEST_TAG_B],
    });
    const docAC = await createFixtureDocument({
      uploadedById: admin.id,
      categoryId: catA.id,
      title: `${TEST_PREFIX}3-A-a-C`,
      status: "PUBLISHED",
      publishedAt: new Date("2026-02-15T10:00:00Z"),
      updatedAt: new Date("2026-02-20T10:00:00Z"),
      tags: [TEST_TAG_A, TEST_TAG_C],
    });
    const docBC = await createFixtureDocument({
      uploadedById: admin.id,
      categoryId: catA.id,
      title: `${TEST_PREFIX}4-B-a-C`,
      status: "PUBLISHED",
      publishedAt: new Date("2026-02-25T10:00:00Z"),
      updatedAt: new Date("2026-02-25T10:00:00Z"),
      tags: [TEST_TAG_B, TEST_TAG_C],
    });
    const docOnlyC = await createFixtureDocument({
      uploadedById: admin.id,
      categoryId: catA.id,
      title: `${TEST_PREFIX}5-Jen-C`,
      status: "PUBLISHED",
      publishedAt: new Date("2026-02-26T10:00:00Z"),
      updatedAt: new Date("2026-02-26T10:00:00Z"),
      tags: [TEST_TAG_C],
    });
    const docArchivedAC = await createFixtureDocument({
      uploadedById: admin.id,
      categoryId: catA.id,
      title: `${TEST_PREFIX}6-Archiv-AC`,
      status: "ARCHIVED",
      publishedAt: new Date("2025-12-01T10:00:00Z"),
      updatedAt: new Date("2026-04-01T10:00:00Z"),
      tags: [TEST_TAG_A, TEST_TAG_C],
    });
    const docDraftAC = await createFixtureDocument({
      uploadedById: admin.id,
      categoryId: catA.id,
      title: `${TEST_PREFIX}7-Koncept-AC`,
      status: "DRAFT",
      tags: [TEST_TAG_A, TEST_TAG_C],
    });
    const docTrashedAC = await createFixtureDocument({
      uploadedById: admin.id,
      categoryId: catA.id,
      title: `${TEST_PREFIX}8-Kos-AC`,
      status: "PUBLISHED",
      deletedAt: new Date("2026-03-10T10:00:00Z"),
      tags: [TEST_TAG_A, TEST_TAG_C],
    });
    const docOtherCategoryAC = await createFixtureDocument({
      uploadedById: admin.id,
      categoryId: catB.id,
      title: `${TEST_PREFIX}9-Jina-Kategorie-AC`,
      status: "PUBLISHED",
      tags: [TEST_TAG_A, TEST_TAG_C],
    });
    const docC4AC = await createFixtureDocument({
      uploadedById: admin.id,
      categoryId: catA.id,
      title: `${TEST_PREFIX}99-C4-DID-Zlin-AC`,
      status: "PUBLISHED",
      publishedAt: new Date("2026-03-05T10:00:00Z"),
      updatedAt: new Date("2026-03-05T10:00:00Z"),
      tags: [TEST_TAG_A, TEST_TAG_C],
      groupIds: [didGroup.id, zlinGroup.id],
    });

    // 1) [{ tagSlugs: ["a", "b"] }, { tagSlugs: ["c"] }] -> má C a zároveň alespoň jeden z A, B
    const cnfABAndC = serializeDocumentListTagGroups([
      { tagSlugs: [TEST_TAG_A, TEST_TAG_B] },
      { tagSlugs: [TEST_TAG_C] },
    ]);
    const t1ABAndC = await resolveDocumentListBlock(t1, {
      categoryId: catA.id,
      tagGroupsJson: cnfABAndC,
      sortBy: "title_asc",
      limit: 50,
      showArchived: false,
    });
    expect(t1ABAndC.items.map((item) => item.id)).toEqual([docAC.id, docBC.id, docC4AC.id]);
    expect(t1ABAndC.items.some((item) => item.id === docOnlyC.id)).toBe(false);
    expect(t1ABAndC.items.some((item) => item.id === docAB.id)).toBe(false);
    expect(t1ABAndC.items.some((item) => item.id === docDraftAC.id)).toBe(false);
    expect(t1ABAndC.items.some((item) => item.id === docTrashedAC.id)).toBe(false);
    expect(t1ABAndC.items.some((item) => item.id === docArchivedAC.id)).toBe(false);
    expect(t1ABAndC.items.some((item) => item.id === docOtherCategoryAC.id)).toBe(false);

    // ABAC: T3 (DID Brno) nesmí vidět C4 (DID Zlín)
    const t3ABAndC = await resolveDocumentListBlock(t3, {
      categoryId: catA.id,
      tagGroupsJson: cnfABAndC,
      sortBy: "title_asc",
      limit: 50,
      showArchived: false,
    });
    expect(t3ABAndC.items.map((item) => item.id)).toEqual([docAC.id, docBC.id]);

    // 2) [{ tagSlugs: ["a"] }, { tagSlugs: ["b"] }] -> pouze dokumenty s oběma štítky A i B
    const cnfAAndB = serializeDocumentListTagGroups([
      { tagSlugs: [TEST_TAG_A] },
      { tagSlugs: [TEST_TAG_B] },
    ]);
    const t1AAndB = await resolveDocumentListBlock(t1, {
      categoryId: catA.id,
      tagGroupsJson: cnfAAndB,
      sortBy: "title_asc",
      limit: 50,
      showArchived: false,
    });
    expect(t1AAndB.items.map((item) => item.id)).toEqual([docAB.id]);
    expect(t1AAndB.tagSlugs).toEqual([TEST_TAG_A, TEST_TAG_B]);

    // 3) [{ tagSlugs: ["a", "b"] }] -> dokumenty se štítkem A nebo B
    const cnfAOrB = serializeDocumentListTagGroups([{ tagSlugs: [TEST_TAG_A, TEST_TAG_B] }]);
    const t3AOrB = await resolveDocumentListBlock(t3, {
      categoryId: catA.id,
      tagGroupsJson: cnfAOrB,
      sortBy: "title_asc",
      limit: 50,
      showArchived: false,
    });
    expect(t3AOrB.items.map((item) => item.id)).toEqual([docOnlyA.id, docAB.id, docAC.id, docBC.id]);
    expect(t3AOrB.items.some((item) => item.id === docOnlyC.id)).toBe(false);

    // 4) showArchived: true + updated_desc zahrne archivovaný dokument, nikdy ne DRAFT/koš
    const t1WithArchived = await resolveDocumentListBlock(t1, {
      categoryId: catA.id,
      tagGroupsJson: cnfABAndC,
      sortBy: "updated_desc",
      limit: 50,
      showArchived: true,
    });
    expect(t1WithArchived.items.map((item) => item.id)).toEqual([
      docArchivedAC.id,
      docC4AC.id,
      docBC.id,
      docAC.id,
    ]);
    expect(t1WithArchived.items[0]?.status).toBe("ARCHIVED");

    // 5) Download archivovaného dokumentu s tagGroupsJson
    expect(
      await getDocumentForDownload({ user: t1, id: docArchivedAC.id, view: "reader" }),
    ).toBeNull();

    await prisma.page.create({
      data: {
        title: `${TEST_PREFIX}Výroční zprávy`,
        slug: `${TEST_PREFIX}vyrocni-zpravy-${Date.now()}`,
        status: "PUBLISHED",
        publishedAt: new Date(),
        authorId: admin.id,
        body: [
          {
            id: "doclist-archive-block",
            type: "documentList",
            props: {
              title: "Archiv zpráv",
              categoryId: catA.id,
              tagGroupsJson: cnfABAndC,
              sortBy: "updated_desc",
              limit: 20,
              showArchived: true,
            },
          },
        ],
      },
    });

    const allowedArchived = await getDocumentForDownload({
      user: t1,
      id: docArchivedAC.id,
      view: "reader",
    });
    expect(allowedArchived?.document.id).toBe(docArchivedAC.id);
    expect(
      await getDocumentForDownload({ user: t1, id: docDraftAC.id, view: "reader" }),
    ).toBeNull();

    // 6) Count API s tagGroupsJson respektuje CNF pravidlo i ABAC (T1=3, T3=2)
    authState.user = t1;
    const t1CountRes = await documentsRoute(
      new Request(
        `http://localhost:3000/api/v1/documents?mode=documentListCount&categoryId=${catA.id}&tagGroupsJson=${encodeURIComponent(cnfABAndC)}&showArchived=false`,
      ),
    );
    expect(t1CountRes.status).toBe(200);
    expect(((await t1CountRes.json()) as { data?: { totalMatches?: number } }).data?.totalMatches).toBe(3);

    authState.user = t3;
    const t3CountRes = await documentsRoute(
      new Request(
        `http://localhost:3000/api/v1/documents?mode=documentListCount&categoryId=${catA.id}&tagGroupsJson=${encodeURIComponent(cnfABAndC)}&showArchived=false`,
      ),
    );
    expect(t3CountRes.status).toBe(200);
    expect(((await t3CountRes.json()) as { data?: { totalMatches?: number } }).data?.totalMatches).toBe(2);

    // 7) Vypnutý modul documents -> skrytý stav bez úniku dat
    await prisma.moduleConfig.update({ where: { moduleKey: "documents" }, data: { enabled: false } });
    try {
      const disabledBody = await resolveDocumentListsForBody(t1, [
        {
          id: "blk-disabled",
          type: "documentList",
          props: {
            title: "Směrnice",
            categoryId: catA.id,
            tagGroupsJson: cnfABAndC,
            sortBy: "title_asc",
            limit: 50,
            showArchived: true,
          },
        },
      ]);
      expect(disabledBody["blk-disabled"]).toEqual({
        moduleEnabled: false,
        items: [],
        categorySlug: null,
        categoryName: null,
        tagSlugs: [],
        hasTagFilter: false,
      });

      authState.user = t1;
      const disabledCountRes = await documentsRoute(
        new Request(
          `http://localhost:3000/api/v1/documents?mode=documentListCount&categoryId=${catA.id}&tagGroupsJson=${encodeURIComponent(cnfABAndC)}`,
        ),
      );
      expect(disabledCountRes.status).toBe(404);
    } finally {
      await prisma.moduleConfig.update({ where: { moduleKey: "documents" }, data: { enabled: true } });
    }
  });
});
