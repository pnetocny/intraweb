import "dotenv/config";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type GroupCategory, type Role } from "../src/generated/prisma/client";
import { DEV_IDENTITIES } from "../src/lib/dev-identities";
import { MODULE_KEYS } from "../src/lib/module-keys";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL není nastavená.");
}

function assertDemoSeedAllowed(): void {
  const authMode = (process.env.AUTH_MODE ?? "").trim().toUpperCase();
  const nodeEnv = (process.env.NODE_ENV ?? "").trim().toLowerCase();
  if (authMode === "ADFS") {
    throw new Error(
      "Vývojový seed s identitami T1–T5 nelze spustit při AUTH_MODE=ADFS. V produkci použijte: npx tsx prisma/seed.prod.ts",
    );
  }
  if (nodeEnv === "production" && authMode !== "DEV") {
    throw new Error(
      "Vývojový seed s identitami T1–T5 nelze spustit při NODE_ENV=production bez AUTH_MODE=DEV. Použijte: npx tsx prisma/seed.prod.ts",
    );
  }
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
  assertDemoSeedAllowed();
  const groups = new Map<string, string>();
  for (const group of GROUP_SEED) {
    const row = await prisma.groupDefinition.upsert({
      where: { category_code: { category: group.category, code: group.code } },
      update: { name: group.name, isActive: true, source: "AD" },
      create: { ...group, source: "AD", isActive: true },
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
        isMandatory: item.key === "C4",
        version: 1,
        publishedAt: new Date("2026-01-15T08:00:00.000Z"),
        deletedAt: null,
        body: [{ type: "paragraph", content: [{ type: "text", text: item.title, styles: {} }] }],
      },
      create: {
        title: item.title,
        slug: item.slug,
        perex: item.title,
        body: [{ type: "paragraph", content: [{ type: "text", text: item.title, styles: {} }] }],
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

  const tagSeeds = [
    { slug: "dovolena-2026", name: "Dovolená 2026" },
    { slug: "bozp-skoleni", name: "BOZP / školení" },
  ];
  for (const tag of tagSeeds) {
    await prisma.tag.upsert({
      where: { slug: tag.slug },
      update: { name: tag.name },
      create: tag,
    });
  }

  const uploadDir = path.resolve(process.env.UPLOAD_DIR ?? "./uploads");
  await mkdir(uploadDir, { recursive: true });
  const documentStorage = "11111111-1111-4111-8111-111111111111.txt";
  const documentBytes = Buffer.from("C4 dokument pro DID a Zlín.\n", "utf8");
  await writeFile(path.join(uploadDir, documentStorage), documentBytes);

  const existingDocument = await prisma.document.findFirst({
    where: { storagePath: documentStorage },
  });
  const document =
    existingDocument ??
    (await prisma.document.create({
      data: {
        title: "C4 dokument DID a Zlín",
        description: "Testovací dokument cílený na DID a Zlín.",
        categoryId: newsCategory.id,
        fileName: "c4-did-zlin.txt",
        mimeType: "text/plain",
        byteSize: documentBytes.byteLength,
        storagePath: documentStorage,
        checksumSha256: createHash("sha256").update(documentBytes).digest("hex"),
        status: "PUBLISHED",
        isQuickLink: true,
        uploadedById: authorId,
      },
    }));
  await prisma.document.update({
    where: { id: document.id },
    data: {
      title: "C4 dokument DID a Zlín",
      status: "PUBLISHED",
      isQuickLink: true,
      deletedAt: null,
      uploadedById: authorId,
    },
  });
  await prisma.contentAudience.deleteMany({ where: { entityType: "DOCUMENT", entityId: document.id } });
  for (const target of [
    { category: "division" as const, code: "DID" },
    { category: "location" as const, code: "ZLIN" },
  ]) {
    const groupId = groups.get(`${target.category}:${target.code}`);
    if (!groupId) {
      throw new Error(`Chybí skupina ${target.category}:${target.code}`);
    }
    await prisma.contentAudience.create({
      data: { entityType: "DOCUMENT", entityId: document.id, groupId },
    });
  }

  const page = await prisma.page.upsert({
    where: { slug: "provozni-rad" },
    update: {
      title: "Provozní řád",
      status: "PUBLISHED",
      publishedAt: new Date("2026-01-15T08:00:00.000Z"),
      deletedAt: null,
      body: [{ type: "paragraph", content: [{ type: "text", text: "Provozní řád intrawebu.", styles: {} }] }],
    },
    create: {
      title: "Provozní řád",
      slug: "provozni-rad",
      body: [{ type: "paragraph", content: [{ type: "text", text: "Provozní řád intrawebu.", styles: {} }] }],
      status: "PUBLISHED",
      authorId,
      publishedAt: new Date("2026-01-15T08:00:00.000Z"),
    },
  });
  await prisma.contentAudience.deleteMany({ where: { entityType: "PAGE", entityId: page.id } });

  const form = await prisma.formDefinition.upsert({
    where: { slug: "zpetna-vazba" },
    update: {
      title: "Zpětná vazba",
      status: "PUBLISHED",
      deletedAt: null,
      body: {
        blocks: [{ type: "paragraph", content: [{ type: "text", text: "Napište nám zpětnou vazbu.", styles: {} }] }],
        fields: [
          { id: "jmeno", type: "text", label: "Jméno", required: true, options: [] },
          { id: "souhlas", type: "checkbox", label: "Souhlasím se zpracováním", required: true, options: [] },
          { id: "tema", type: "select", label: "Téma", required: true, options: ["IT", "HR"] },
        ],
      },
    },
    create: {
      title: "Zpětná vazba",
      slug: "zpetna-vazba",
      status: "PUBLISHED",
      authorId,
      body: {
        blocks: [{ type: "paragraph", content: [{ type: "text", text: "Napište nám zpětnou vazbu.", styles: {} }] }],
        fields: [
          { id: "jmeno", type: "text", label: "Jméno", required: true, options: [] },
          { id: "souhlas", type: "checkbox", label: "Souhlasím se zpracováním", required: true, options: [] },
          { id: "tema", type: "select", label: "Téma", required: true, options: ["IT", "HR"] },
        ],
      },
    },
  });
  await prisma.contentAudience.deleteMany({ where: { entityType: "FORM", entityId: form.id } });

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

  await seedMerch({
    users,
    groups,
    uploadDir,
  });
}

function merchPlaceholderSvg(title: string): Buffer {
  const safe = title.replace(/[<>&]/g, "");
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480"><rect width="640" height="480" fill="#1b365d"/><text x="320" y="240" text-anchor="middle" fill="#ffffff" font-size="36" font-family="Segoe UI, sans-serif">${safe}</text></svg>`,
    "utf8",
  );
}

async function seedMerch(input: {
  users: Map<string, string>;
  groups: Map<string, string>;
  uploadDir: string;
}) {
  const merchModule = await prisma.moduleConfig.findUnique({ where: { moduleKey: "merch" } });
  const currentSettings =
    merchModule?.settings && typeof merchModule.settings === "object" && !Array.isArray(merchModule.settings)
      ? (merchModule.settings as Record<string, unknown>)
      : {};
  if (typeof currentSettings.creditToCzkRate !== "number") {
    await prisma.moduleConfig.update({
      where: { moduleKey: "merch" },
      data: { settings: { ...currentSettings, creditToCzkRate: 1 } },
    });
  }

  const hoodieImage = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1.svg";
  const mugImage = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2.svg";
  const poloImage = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3.svg";
  await writeFile(path.join(input.uploadDir, hoodieImage), merchPlaceholderSvg("Firemní mikina"));
  await writeFile(path.join(input.uploadDir, mugImage), merchPlaceholderSvg("Termohrnek"));
  await writeFile(path.join(input.uploadDir, poloImage), merchPlaceholderSvg("EPA polo"));

  const hoodie = await prisma.merchProduct.upsert({
    where: { slug: "firemni-mikina" },
    update: {
      name: "Firemní mikina",
      description: "Firemní mikina s kapucí. Vyberte barvu a velikost.",
      creditPrice: 1200,
      imagePath: hoodieImage,
      isActive: true,
    },
    create: {
      name: "Firemní mikina",
      slug: "firemni-mikina",
      description: "Firemní mikina s kapucí. Vyberte barvu a velikost.",
      creditPrice: 1200,
      imagePath: hoodieImage,
      isActive: true,
    },
  });
  await prisma.contentAudience.deleteMany({ where: { entityType: "MERCH_PRODUCT", entityId: hoodie.id } });

  const sizes = ["XS", "S", "M", "L", "XL", "XXL"] as const;
  const colors = ["bílá", "černá"] as const;
  for (const color of colors) {
    for (const size of sizes) {
      const sku = `MIKINA-${size}-${color === "bílá" ? "BILA" : "CERNA"}`;
      const soldOut = size === "XS" && color === "bílá";
      await prisma.merchProductVariant.upsert({
        where: { sku },
        update: {
          productId: hoodie.id,
          size,
          color,
          isActive: true,
        },
        create: {
          productId: hoodie.id,
          sku,
          size,
          color,
          stock: soldOut ? 0 : 8,
          isActive: true,
        },
      });
    }
  }

  const mug = await prisma.merchProduct.upsert({
    where: { slug: "firemni-termohrnek" },
    update: {
      name: "Firemní termohrnek",
      description: "Nerezový termohrnek s firemním logem.",
      creditPrice: 350,
      imagePath: mugImage,
      isActive: true,
    },
    create: {
      name: "Firemní termohrnek",
      slug: "firemni-termohrnek",
      description: "Nerezový termohrnek s firemním logem.",
      creditPrice: 350,
      imagePath: mugImage,
      isActive: true,
    },
  });
  await prisma.contentAudience.deleteMany({ where: { entityType: "MERCH_PRODUCT", entityId: mug.id } });
  await prisma.merchProductVariant.upsert({
    where: { sku: "HRNEK-DEFAULT" },
    update: { productId: mug.id, size: null, color: null, isActive: true },
    create: {
      productId: mug.id,
      sku: "HRNEK-DEFAULT",
      size: null,
      color: null,
      stock: 25,
      isActive: true,
    },
  });

  const polo = await prisma.merchProduct.upsert({
    where: { slug: "epa-polo-tricko" },
    update: {
      name: "EPA polo tričko",
      description: "Polo tričko určené jen pro divizi EPA.",
      creditPrice: 600,
      imagePath: poloImage,
      isActive: true,
    },
    create: {
      name: "EPA polo tričko",
      slug: "epa-polo-tricko",
      description: "Polo tričko určené jen pro divizi EPA.",
      creditPrice: 600,
      imagePath: poloImage,
      isActive: true,
    },
  });
  await prisma.contentAudience.deleteMany({ where: { entityType: "MERCH_PRODUCT", entityId: polo.id } });
  const epaGroupId = input.groups.get("division:EPA");
  if (!epaGroupId) {
    throw new Error("Chybí skupina division:EPA");
  }
  await prisma.contentAudience.create({
    data: { entityType: "MERCH_PRODUCT", entityId: polo.id, groupId: epaGroupId },
  });
  for (const size of ["S", "M", "L", "XL", "XXL"] as const) {
    const sku = `EPA-POLO-${size}-CERNA`;
    await prisma.merchProductVariant.upsert({
      where: { sku },
      update: { productId: polo.id, size, color: "černá", isActive: true },
      create: {
        productId: polo.id,
        sku,
        size,
        color: "černá",
        stock: 6,
        isActive: true,
      },
    });
  }

  const t5 = input.users.get("T5");
  if (!t5) {
    throw new Error("Chybí identita T5.");
  }
  const creditSeed: Array<{ key: string; amount: number }> = [
    { key: "T1", amount: 1500 },
    { key: "T2", amount: 500 },
  ];
  for (const row of creditSeed) {
    const userId = input.users.get(row.key);
    if (!userId) {
      throw new Error(`Chybí identita ${row.key}.`);
    }
    const existing = await prisma.merchCreditLedger.findFirst({
      where: { userId, reason: "SEED_INITIAL" },
    });
    if (!existing) {
      await prisma.merchCreditLedger.create({
        data: {
          userId,
          delta: row.amount,
          reason: "SEED_INITIAL",
          createdById: t5,
        },
      });
    }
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
