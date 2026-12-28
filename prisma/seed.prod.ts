import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type GroupCategory } from "../src/generated/prisma/client";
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
  for (const group of GROUP_SEED) {
    await prisma.groupDefinition.upsert({
      where: { category_code: { category: group.category, code: group.code } },
      update: { name: group.name, isActive: true, source: "AD" },
      create: { ...group, source: "AD", isActive: true },
    });
  }

  for (const category of CATEGORY_SEED) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      update: { name: category.name, sortOrder: category.sortOrder, isActive: true },
      create: { ...category, isActive: true },
    });
  }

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
    throw new Error("Produkční seed musí založit právě jeden GLOBAL layout.");
  }

  console.log(
    [
      "Produkční seed dokončen: ModuleConfig, Category, GroupDefinition, SiteSettings a GLOBAL DashboardLayout.",
      "Identity T1–T5, články C0–C8, mock kredity ani ukázkový merch se nezakládají.",
      "První ADMIN: po úspěšném ADFS přihlášení nastavte roli ADMIN u konkrétního účtu v tabulce User (e-mail z ADFS). Seed žádného uživatele nevytváří.",
    ].join("\n"),
  );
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
