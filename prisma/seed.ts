import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type GroupCategory, type Role } from "../src/generated/prisma/client";
import { DEV_IDENTITIES } from "../src/lib/dev-identities";
import { MODULE_KEYS } from "../src/lib/module-keys";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL není nastavená.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const GROUP_SEED: Array<{ category: GroupCategory; code: string; name: string }> = [
  { category: "position", code: "TEAM_LEADER", name: "Team leader" },
  { category: "position", code: "EMPLOYEE", name: "Zaměstnanec" },
  { category: "division", code: "DID", name: "DID" },
  { category: "division", code: "EPA", name: "EPA" },
  { category: "division", code: "GS", name: "GS" },
  { category: "location", code: "ZLIN", name: "Zlín" },
  { category: "location", code: "OSTRAVA", name: "Ostrava" },
  { category: "location", code: "BRNO", name: "Brno" },
];

const CATEGORY_SEED = [
  { slug: "hr", name: "HR", sortOrder: 10 },
  { slug: "it", name: "IT", sortOrder: 20 },
  { slug: "bozp", name: "BOZP", sortOrder: 30 },
  { slug: "finance", name: "Finance", sortOrder: 40 },
  { slug: "akce", name: "Akce", sortOrder: 50 },
  { slug: "metodika", name: "Metodika", sortOrder: 60 },
  { slug: "novinky", name: "Novinky", sortOrder: 70 },
];

const CONTENT_SEED: Array<{
  key: string;
  title: string;
  slug: string;
  groups: Array<{ category: GroupCategory; code: string }>;
}> = [
  { key: "C0", title: "C0 — bez cílení", slug: "c0-bez-cileni", groups: [] },
  {
    key: "C1",
    title: "C1 — position TEAM_LEADER",
    slug: "c1-team-leader",
    groups: [{ category: "position", code: "TEAM_LEADER" }],
  },
  {
    key: "C2",
    title: "C2 — division DID",
    slug: "c2-division-did",
    groups: [{ category: "division", code: "DID" }],
  },
  {
    key: "C3",
    title: "C3 — location ZLIN",
    slug: "c3-location-zlin",
    groups: [{ category: "location", code: "ZLIN" }],
  },
  {
    key: "C4",
    title: "C4 — DID a Zlín",
    slug: "c4-did-zlin",
    groups: [
      { category: "division", code: "DID" },
      { category: "location", code: "ZLIN" },
    ],
  },
  {
    key: "C5",
    title: "C5 — DID nebo EPA",
    slug: "c5-did-epa",
    groups: [
      { category: "division", code: "DID" },
      { category: "division", code: "EPA" },
    ],
  },
  {
    key: "C6",
    title: "C6 — EMPLOYEE a EPA",
    slug: "c6-employee-epa",
    groups: [
      { category: "position", code: "EMPLOYEE" },
      { category: "division", code: "EPA" },
    ],
  },
  {
    key: "C7",
    title: "C7 — Ostrava nebo Brno",
    slug: "c7-ostrava-brno",
    groups: [
      { category: "location", code: "OSTRAVA" },
      { category: "location", code: "BRNO" },
    ],
  },
  {
    key: "C8",
    title: "C8 — division GS",
    slug: "c8-division-gs",
    groups: [{ category: "division", code: "GS" }],
  },
];

const GLOBAL_WIDGETS = [
  { widgetKey: "mandatory-reads", x: 0, y: 0, w: 6, h: 4, enabled: true },
  { widgetKey: "latest-news", x: 6, y: 0, w: 6, h: 4, enabled: true },
  { widgetKey: "quick-links", x: 0, y: 4, w: 4, h: 3, enabled: true },
  { widgetKey: "attendance-today", x: 4, y: 4, w: 4, h: 3, enabled: true },
  { widgetKey: "calendar-upcoming", x: 8, y: 4, w: 4, h: 3, enabled: true },
  { widgetKey: "people-newcomers", x: 0, y: 7, w: 4, h: 3, enabled: true },
  { widgetKey: "merch-credit", x: 4, y: 7, w: 4, h: 3, enabled: true },
  { widgetKey: "chatbot-entry", x: 8, y: 7, w: 4, h: 3, enabled: true },
];

function moduleEnabledByDefault(moduleKey: string): boolean {
  if (process.env.MODULE_SEED_ALL_ENABLED === "false") {
    return moduleKey === "dashboard";
  }
  const envKey = `MODULE_${moduleKey.toUpperCase()}`;
  const raw = process.env[envKey];
  if (raw === "false") {
    return false;
  }
  return true;
}

async function main() {
  const groups = new Map<string, string>();
  for (const group of GROUP_SEED) {
    const row = await prisma.groupDefinition.upsert({
      where: { category_code: { category: group.category, code: group.code } },
      update: { name: group.name, isActive: true, source: "LOCAL" },
      create: { ...group, source: "LOCAL", isActive: true },
    });
    groups.set(`${group.category}:${group.code}`, row.id);
  }

  for (const category of CATEGORY_SEED) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      update: { name: category.name, sortOrder: category.sortOrder, isActive: true },
      create: { ...category, isActive: true },
    });
  }

  const newsCategory = await prisma.category.findUniqueOrThrow({ where: { slug: "novinky" } });

  for (const [index, moduleKey] of MODULE_KEYS.entries()) {
    await prisma.moduleConfig.upsert({
      where: { moduleKey },
      update: {},
      create: {
        moduleKey,
        enabled: moduleEnabledByDefault(moduleKey),
        sortOrder: (index + 1) * 10,
        settings: {},
      },
    });
  }

  await prisma.siteSettings.upsert({
    where: { id: 1 },
    update: {
      siteName: process.env.SITE_NAME ?? "Intraweb",
    },
    create: {
      id: 1,
      siteName: process.env.SITE_NAME ?? "Intraweb",
      defaultLocale: "cs",
      timezone: "Europe/Prague",
    },
  });

  const users = new Map<string, string>();
  for (const identity of DEV_IDENTITIES) {
    const user = await prisma.user.upsert({
      where: { email: identity.email },
      update: {
        name: identity.name,
        role: identity.role as Role,
        isActive: true,
      },
      create: {
        email: identity.email,
        name: identity.name,
        role: identity.role as Role,
        isActive: true,
      },
    });
    users.set(identity.key, user.id);

    const memberships = [
      { category: "position" as const, code: identity.position },
      { category: "division" as const, code: identity.division },
      { category: "location" as const, code: identity.location },
    ];

    await prisma.userGroup.deleteMany({ where: { userId: user.id } });
    for (const membership of memberships) {
      const groupId = groups.get(`${membership.category}:${membership.code}`);
      if (!groupId) {
        throw new Error(`Chybí skupina ${membership.category}:${membership.code}`);
      }
      await prisma.userGroup.create({
        data: { userId: user.id, groupId },
      });
    }
  }

  const editorId = users.get("T4");
  if (!editorId) {
    throw new Error("Chybí identita T4.");
  }
  await prisma.editorPermission.upsert({
    where: { userId_moduleKey: { userId: editorId, moduleKey: "news" } },
    update: {
      canView: true,
      canCreate: true,
      canEdit: true,
      canPublish: false,
      canDelete: false,
      canManage: false,
    },
    create: {
      userId: editorId,
      moduleKey: "news",
      canView: true,
      canCreate: true,
      canEdit: true,
      canPublish: false,
      canDelete: false,
      canManage: false,
    },
  });

  const authorId = users.get("T5");
  if (!authorId) {
    throw new Error("Chybí identita T5.");
  }

  for (const item of CONTENT_SEED) {
    const article = await prisma.article.upsert({
      where: { slug: item.slug },
      update: {
        title: item.title,
        perex: item.title,
        status: "PUBLISHED",
        version: 1,
        publishedAt: new Date("2026-01-15T08:00:00.000Z"),
        deletedAt: null,
      },
      create: {
        title: item.title,
        slug: item.slug,
        perex: item.title,
        body: [{ type: "paragraph", content: item.title }],
        status: "PUBLISHED",
        categoryId: newsCategory.id,
        authorId,
        isMandatory: item.key === "C4",
        version: 1,
        publishedAt: new Date("2026-01-15T08:00:00.000Z"),
      },
    });

    await prisma.contentAudience.deleteMany({
      where: { entityType: "ARTICLE", entityId: article.id },
    });
    for (const target of item.groups) {
      const groupId = groups.get(`${target.category}:${target.code}`);
      if (!groupId) {
        throw new Error(`Chybí skupina ${target.category}:${target.code}`);
      }
      await prisma.contentAudience.create({
        data: {
          entityType: "ARTICLE",
          entityId: article.id,
          groupId,
        },
      });
    }

    await prisma.documentChunk.deleteMany({ where: { articleId: article.id } });
    await prisma.documentChunk.create({
      data: {
        articleId: article.id,
        chunkIndex: 0,
        content: `${item.key} testovací chunk`,
        tokenCount: 8,
        metadata: { source: item.key },
      },
    });
  }

  const globalLayouts = await prisma.dashboardLayout.findMany({ where: { scope: "GLOBAL" } });
  if (globalLayouts.length === 0) {
    await prisma.dashboardLayout.create({
      data: {
        scope: "GLOBAL",
        userId: null,
        role: null,
        widgets: GLOBAL_WIDGETS,
      },
    });
  } else if (globalLayouts.length === 1) {
    await prisma.dashboardLayout.update({
      where: { id: globalLayouts[0].id },
      data: { widgets: GLOBAL_WIDGETS, userId: null, role: null },
    });
  } else {
    throw new Error("DashboardLayout obsahuje více než jeden GLOBAL řádek.");
  }

  const globalCount = await prisma.dashboardLayout.count({ where: { scope: "GLOBAL" } });
  if (globalCount !== 1) {
    throw new Error("Seed musí založit právě jeden GLOBAL layout.");
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
