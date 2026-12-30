import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { MODULE_KEYS } from "../src/lib/module-keys";
import { remapLegacyGroups, upsertGroupCatalog } from "../src/lib/group-remap";
import { bootstrapAdminFromEnv } from "../src/lib/seed-guards";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL není nastavená.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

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

function defaultModuleSettings(moduleKey: string): Record<string, number> {
  if (moduleKey === "news") {
    return { mandatoryReminderMinutes: 60 };
  }
  if (moduleKey === "merch") {
    return { creditToCzkRate: 1 };
  }
  return {};
}

async function main() {
  await upsertGroupCatalog(prisma);
  await remapLegacyGroups(prisma);

  for (const category of CATEGORY_SEED) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      update: {},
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
        settings: defaultModuleSettings(moduleKey),
      },
    });
  }

  await prisma.siteSettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      siteName: process.env.SITE_NAME ?? "Monet+ Intranet",
      logoPath: "/icons/logo-monet-black.png",
      faviconPath: "/icons/icon.svg",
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
  } else if (globalLayouts.length > 1) {
    throw new Error("DashboardLayout obsahuje více než jeden GLOBAL řádek.");
  }

  const globalCount = await prisma.dashboardLayout.count({ where: { scope: "GLOBAL" } });
  if (globalCount !== 1) {
    throw new Error("Produkční seed musí založit právě jeden GLOBAL layout.");
  }

  const bootstrap = await bootstrapAdminFromEnv(prisma, process.env);

  const adminNote =
    bootstrap.action === "created"
      ? `Bootstrap ADMIN účtu: založen aktivní účet ${bootstrap.email} s adObjectId = null (spáruje se při prvním ADFS přihlášení).`
      : bootstrap.action === "promoted"
        ? `Bootstrap ADMIN účtu: existující účet ${bootstrap.email} povýšen na aktivního ADMINa (adObjectId beze změny).`
        : bootstrap.action === "unchanged"
          ? `Bootstrap ADMIN účtu: účet ${bootstrap.email} je už aktivní ADMIN.`
          : "Bootstrap ADMIN účtu nebyl zadán (BOOTSTRAP_ADMIN_EMAIL není nastaveno). Pro první přihlášení přes ADFS nastavte BOOTSTRAP_ADMIN_EMAIL a spusťte seed znovu, nebo založte účet v tabulce User s adObjectId = NULL.";

  console.log(
    [
      "Produkční seed dokončen: ModuleConfig, Category, GroupDefinition, SiteSettings a GLOBAL DashboardLayout.",
      "Identity T1–T5, články C0–C8, mock kredity ani ukázkový merch se nezakládají.",
      adminNote,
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
