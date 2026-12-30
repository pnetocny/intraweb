import "dotenv/config";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type GroupCategory, type Role } from "../src/generated/prisma/client";
import { DEV_IDENTITIES } from "../src/lib/dev-identities";
import { MODULE_KEYS } from "../src/lib/module-keys";
import { remapLegacyGroups, upsertGroupCatalog } from "../src/lib/group-remap";
import { assertDemoSeedAllowed } from "../src/lib/seed-guards";
import { seedDemoContent } from "./seed-demo-content";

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

const CONTENT_SEED: Array<{
  key: string;
  title: string;
  slug: string;
  perex: string;
  groups: Array<{ category: GroupCategory; code: string }>;
}> = [
  {
    key: "C0",
    title: "C0 — bez cílení",
    slug: "c0-bez-cileni",
    perex: "Ukázková aktualita bez cílení, viditelná všem zaměstnancům.",
    groups: [],
  },
  {
    key: "C1",
    title: "C1 — position TEAM_LEADER",
    slug: "c1-team-leader",
    perex: "Ukázková aktualita určená jen team leaderům.",
    groups: [{ category: "position", code: "TEAM_LEADER" }],
  },
  {
    key: "C2",
    title: "C2 — division DID",
    slug: "c2-division-did",
    perex: "Ukázková aktualita cílená na divizi DID.",
    groups: [{ category: "division", code: "DID" }],
  },
  {
    key: "C3",
    title: "C3 — location ZLIN_ZA_DVOREM",
    slug: "c3-location-zlin",
    perex: "Ukázková aktualita pro lokaci Zlín, Za Dvorem.",
    groups: [{ category: "location", code: "ZLIN_ZA_DVOREM" }],
  },
  {
    key: "C4",
    title: "C4 — DID a Zlín",
    slug: "c4-did-zlin",
    perex: "Povinná ukázková zpráva pro divizi DID a lokaci Zlín, Za Dvorem.",
    groups: [
      { category: "division", code: "DID" },
      { category: "location", code: "ZLIN_ZA_DVOREM" },
    ],
  },
  {
    key: "C5",
    title: "C5 — DID nebo EPA",
    slug: "c5-did-epa",
    perex: "Ukázková aktualita pro divize DID nebo EPA.",
    groups: [
      { category: "division", code: "DID" },
      { category: "division", code: "EPA" },
    ],
  },
  {
    key: "C6",
    title: "C6 — EMPLOYEE a EPA",
    slug: "c6-employee-epa",
    perex: "Ukázková aktualita pro zaměstnance divize EPA.",
    groups: [
      { category: "position", code: "EMPLOYEE" },
      { category: "division", code: "EPA" },
    ],
  },
  {
    key: "C7",
    title: "C7 — Ostrava nebo Brno",
    slug: "c7-ostrava-brno",
    perex: "Ukázková aktualita pro lokace Ostrava, Skelet nebo Brno, FIMU.",
    groups: [
      { category: "location", code: "OSTRAVA_SKELET" },
      { category: "location", code: "BRNO_FIMU" },
    ],
  },
  {
    key: "C8",
    title: "C8 — division GS",
    slug: "c8-division-gs",
    perex: "Ukázková aktualita cílená na divizi G&S.",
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
  const groups = await upsertGroupCatalog(prisma);
  await remapLegacyGroups(prisma);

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
      siteName: process.env.SITE_NAME ?? "Monet+ Intranet",
      logoPath: "/icons/logo-monet-black.png",
      faviconPath: "/icons/icon.svg",
    },
    create: {
      id: 1,
      siteName: process.env.SITE_NAME ?? "Monet+ Intranet",
      logoPath: "/icons/logo-monet-black.png",
      faviconPath: "/icons/icon.svg",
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

  const directorySeed: Record<
    string,
    { lastName: string; firstName: string; team: string; jobTitle: string; phone: string; managerKey: string | null }
  > = {
    T1: {
      lastName: "Dvořák",
      firstName: "Martin",
      team: "DID Zlín",
      jobTitle: "Team leader DID",
      phone: "+420 577 100 101",
      managerKey: "T4",
    },
    T2: {
      lastName: "Procházka",
      firstName: "Jakub",
      team: "EPA Ostrava",
      jobTitle: "Specialista EPA",
      phone: "+420 596 100 102",
      managerKey: "T5",
    },
    T3: {
      lastName: "Černá",
      firstName: "Eva",
      team: "DID Brno",
      jobTitle: "Specialista DID",
      phone: "+420 541 100 103",
      managerKey: "T1",
    },
    T4: {
      lastName: "Svobodová",
      firstName: "Jana",
      team: "Komunikace",
      jobTitle: "Editor obsahu",
      phone: "+420 577 100 104",
      managerKey: "T5",
    },
    T5: {
      lastName: "Novák",
      firstName: "Petr",
      team: "Vedení",
      jobTitle: "Správce intranetu",
      phone: "+420 577 100 105",
      managerKey: null,
    },
  };
  for (const [key, profile] of Object.entries(directorySeed)) {
    const userId = users.get(key);
    if (!userId) {
      throw new Error(`Chybí identita ${key}.`);
    }
    await prisma.user.update({
      where: { id: userId },
      data: {
        lastName: profile.lastName,
        firstName: profile.firstName,
        team: profile.team,
        jobTitle: profile.jobTitle,
        phone: profile.phone,
      },
    });
  }
  for (const [key, profile] of Object.entries(directorySeed)) {
    const userId = users.get(key);
    const managerId = profile.managerKey ? users.get(profile.managerKey) : null;
    if (!userId) {
      throw new Error(`Chybí identita ${key}.`);
    }
    await prisma.user.update({
      where: { id: userId },
      data: { managerId: managerId ?? null },
    });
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
      canMarkMandatory: false,
      canViewReceipts: false,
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
      canMarkMandatory: false,
      canViewReceipts: false,
    },
  });
  await prisma.editorPermission.deleteMany({
    where: { userId: editorId, moduleKey: { not: "news" } },
  });

  const authorId = users.get("T5");
  if (!authorId) {
    throw new Error("Chybí identita T5.");
  }

  for (const item of CONTENT_SEED) {
    const existingArticle = await prisma.article.findUnique({ where: { slug: item.slug } });
    if (existingArticle?.deletedAt) {
      continue;
    }
    const article = existingArticle
      ? await prisma.article.update({
          where: { id: existingArticle.id },
          data: {
            title: item.title,
            perex: item.perex,
            status: "PUBLISHED",
            isMandatory: item.key === "C4",
            version: 1,
            publishedAt: new Date("2026-01-15T08:00:00.000Z"),
            body: [{ type: "paragraph", content: [{ type: "text", text: item.title, styles: {} }] }],
          },
        })
      : await prisma.article.create({
          data: {
            title: item.title,
            slug: item.slug,
            perex: item.perex,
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

  const existingEditorMandatory = await prisma.article.findUnique({
    where: { slug: "testovaci-povinna-zprava-editora" },
  });
  if (!existingEditorMandatory?.deletedAt) {
    const editorMandatory = existingEditorMandatory
      ? await prisma.article.update({
          where: { id: existingEditorMandatory.id },
          data: {
            title: "Testovací povinná zpráva editora",
            perex: "Povinná zpráva autora T4 pro kontrolu přehledu potvrzení.",
            status: "PUBLISHED",
            isMandatory: true,
            version: 1,
            publishedAt: new Date("2026-12-21T08:00:00.000Z"),
            authorId: editorId,
            categoryId: newsCategory.id,
            body: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Testovací povinná zpráva editora T4.", styles: {} }],
              },
            ],
          },
        })
      : await prisma.article.create({
          data: {
            title: "Testovací povinná zpráva editora",
            slug: "testovaci-povinna-zprava-editora",
            perex: "Povinná zpráva autora T4 pro kontrolu přehledu potvrzení.",
            body: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Testovací povinná zpráva editora T4.", styles: {} }],
              },
            ],
            status: "PUBLISHED",
            categoryId: newsCategory.id,
            authorId: editorId,
            isMandatory: true,
            version: 1,
            publishedAt: new Date("2026-12-21T08:00:00.000Z"),
          },
        });
    await prisma.contentAudience.deleteMany({
      where: { entityType: "ARTICLE", entityId: editorMandatory.id },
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
  if (!existingDocument?.deletedAt) {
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
          publishedAt: new Date("2026-01-15T08:00:00.000Z"),
          isQuickLink: true,
          uploadedById: authorId,
        },
      }));
    if (existingDocument) {
      await prisma.document.update({
        where: { id: document.id },
        data: {
          title: "C4 dokument DID a Zlín",
          status: "PUBLISHED",
          publishedAt: document.publishedAt ?? new Date("2026-01-15T08:00:00.000Z"),
          archivedAt: null,
          isQuickLink: true,
          uploadedById: authorId,
        },
      });
    }
    await prisma.contentAudience.deleteMany({ where: { entityType: "DOCUMENT", entityId: document.id } });
    for (const target of [
      { category: "division" as const, code: "DID" },
      { category: "location" as const, code: "ZLIN_ZA_DVOREM" },
    ]) {
      const groupId = groups.get(`${target.category}:${target.code}`);
      if (!groupId) {
        throw new Error(`Chybí skupina ${target.category}:${target.code}`);
      }
      await prisma.contentAudience.create({
        data: { entityType: "DOCUMENT", entityId: document.id, groupId },
      });
    }
  }

  const existingProvozniRad = await prisma.page.findUnique({ where: { slug: "provozni-rad" } });
  if (!existingProvozniRad?.deletedAt) {
    const page = existingProvozniRad
      ? await prisma.page.update({
          where: { id: existingProvozniRad.id },
          data: {
            title: "Provozní řád",
            status: "PUBLISHED",
            publishedAt: new Date("2026-01-15T08:00:00.000Z"),
            sortOrder: 60,
            body: [{ type: "paragraph", content: [{ type: "text", text: "Provozní řád intrawebu.", styles: {} }] }],
          },
        })
      : await prisma.page.create({
          data: {
            title: "Provozní řád",
            slug: "provozni-rad",
            body: [{ type: "paragraph", content: [{ type: "text", text: "Provozní řád intrawebu.", styles: {} }] }],
            status: "PUBLISHED",
            authorId,
            publishedAt: new Date("2026-01-15T08:00:00.000Z"),
            sortOrder: 60,
          },
        });
    await prisma.contentAudience.deleteMany({ where: { entityType: "PAGE", entityId: page.id } });
  }

  const extraPages = [
    {
      slug: "benefity",
      title: "Benefity a stravenky",
      text: "Přehled zaměstnaneckých benefitů a stravenkového programu.",
      sortOrder: 10,
    },
    {
      slug: "logomanual",
      title: "Logomanuál značky Monet+ pro interní komunikaci",
      text: "Pravidla použití loga Monet+ v interních materiálech.",
      sortOrder: 45,
    },
  ];
  for (const extra of extraPages) {
    const existing = await prisma.page.findUnique({ where: { slug: extra.slug } });
    if (existing?.deletedAt) {
      continue;
    }
    if (existing) {
      await prisma.page.update({
        where: { id: existing.id },
        data: {
          title: extra.title,
          status: "PUBLISHED",
          publishedAt: new Date("2026-01-15T08:00:00.000Z"),
          sortOrder: extra.sortOrder,
          body: [{ type: "paragraph", content: [{ type: "text", text: extra.text, styles: {} }] }],
        },
      });
      continue;
    }
    await prisma.page.create({
      data: {
        title: extra.title,
        slug: extra.slug,
        body: [{ type: "paragraph", content: [{ type: "text", text: extra.text, styles: {} }] }],
        status: "PUBLISHED",
        authorId,
        publishedAt: new Date("2026-01-15T08:00:00.000Z"),
        sortOrder: extra.sortOrder,
      },
    });
  }

  const existingFeedbackForm = await prisma.formDefinition.findUnique({ where: { slug: "zpetna-vazba" } });
  if (!existingFeedbackForm?.deletedAt) {
    const feedbackBody = {
      blocks: [{ type: "paragraph", content: [{ type: "text", text: "Napište nám zpětnou vazbu.", styles: {} }] }],
      fields: [
        { id: "jmeno", type: "text", label: "Jméno", required: true, options: [] },
        { id: "souhlas", type: "checkbox", label: "Souhlasím se zpracováním", required: true, options: [] },
        { id: "tema", type: "select", label: "Téma", required: true, options: ["IT", "HR"] },
      ],
    };
    const form = existingFeedbackForm
      ? await prisma.formDefinition.update({
          where: { id: existingFeedbackForm.id },
          data: {
            title: "Zpětná vazba",
            status: "PUBLISHED",
            publishedAt: new Date("2026-01-15T08:00:00.000Z"),
            archivedAt: null,
            body: feedbackBody,
          },
        })
      : await prisma.formDefinition.create({
          data: {
            title: "Zpětná vazba",
            slug: "zpetna-vazba",
            status: "PUBLISHED",
            publishedAt: new Date("2026-01-15T08:00:00.000Z"),
            authorId,
            body: feedbackBody,
          },
        });
    await prisma.contentAudience.deleteMany({ where: { entityType: "FORM", entityId: form.id } });
  }

  const eventFormBody = {
    blocks: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Ohodnoťte prosím průběh firemní akce. Formulář je anonymní.", styles: {} }],
      },
    ],
    fields: [
      {
        id: "celkova-spokojenost",
        type: "rating_scale",
        label: "Celková spokojenost s akcí",
        required: true,
        options: [],
        min: 1,
        max: 5,
        leftLabel: "Velmi nespokojen/a",
        rightLabel: "Velmi spokojen/a",
        displayStyle: "stars",
      },
      {
        id: "organizace-program",
        type: "semantic_differential",
        label: "Organizace a program",
        required: true,
        options: [],
        steps: 5,
        pairs: [
          { id: "prehlednost", leftLabel: "Přehledné", rightLabel: "Nepřehledné" },
          { id: "tempo", leftLabel: "Rychlé", rightLabel: "Pomalé" },
          { id: "uzitecnost", leftLabel: "Užitečné", rightLabel: "Zbytečné" },
        ],
      },
      { id: "komentar", type: "textarea", label: "Další komentář", required: false, options: [] },
    ],
  };
  const eventWorkflow = {
    isAnonymous: true,
    allowMultipleSubmissions: false,
    confirmationMessage: "Děkujeme za zpětnou vazbu k firemní akci.",
    notifyUserIds: [authorId],
    notifySlack: false,
  };
  const existingEventForm = await prisma.formDefinition.findUnique({ where: { slug: "zpetna-vazba-firemni-akce" } });
  if (!existingEventForm?.deletedAt) {
    const eventForm = existingEventForm
      ? await prisma.formDefinition.update({
          where: { id: existingEventForm.id },
          data: {
            title: "Zpětná vazba z firemní akce",
            status: "PUBLISHED",
            publishedAt: new Date("2026-01-15T08:00:00.000Z"),
            archivedAt: null,
            body: eventFormBody,
            workflowConfig: eventWorkflow,
          },
        })
      : await prisma.formDefinition.create({
          data: {
            title: "Zpětná vazba z firemní akce",
            slug: "zpetna-vazba-firemni-akce",
            status: "PUBLISHED",
            publishedAt: new Date("2026-01-15T08:00:00.000Z"),
            authorId,
            body: eventFormBody,
            workflowConfig: eventWorkflow,
          },
        });
    await prisma.contentAudience.deleteMany({ where: { entityType: "FORM", entityId: eventForm.id } });
    const existingSubmissions = await prisma.formSubmission.count({ where: { formId: eventForm.id } });
    if (existingSubmissions === 0) {
      const sampleRespondents = ["T1", "T2", "T3"]
        .map((key) => users.get(key))
        .filter((id): id is string => Boolean(id));
      const samplePayloads = [
        {
          "celkova-spokojenost": 5,
          "organizace-program": { prehlednost: 2, tempo: 2, uzitecnost: 1 },
          komentar: "Skvělá organizace a program.",
        },
        {
          "celkova-spokojenost": 4,
          "organizace-program": { prehlednost: 2, tempo: 3, uzitecnost: 2 },
          komentar: "Příště prosím kratší úvod.",
        },
        {
          "celkova-spokojenost": 3,
          "organizace-program": { prehlednost: 3, tempo: 4, uzitecnost: 2 },
          komentar: "",
        },
      ];
      for (const [index, userId] of sampleRespondents.entries()) {
        await prisma.formSubmission.create({
          data: {
            formId: eventForm.id,
            userId,
            payload: samplePayloads[index] ?? samplePayloads[0]!,
            workflowStatus: index === 0 ? "NEW" : index === 1 ? "IN_PROGRESS" : "RESOLVED",
            assignedToId: index === 1 ? authorId : null,
            internalNote: index === 1 ? "Ověřit kapacitu sálu." : null,
          },
        });
      }
    }
  }

  const newsModule = await prisma.moduleConfig.findUnique({ where: { moduleKey: "news" } });
  const newsSettings =
    newsModule?.settings && typeof newsModule.settings === "object" && !Array.isArray(newsModule.settings)
      ? (newsModule.settings as Record<string, unknown>)
      : {};
  if (typeof newsSettings.mandatoryReminderMinutes !== "number") {
    await prisma.moduleConfig.update({
      where: { moduleKey: "news" },
      data: { settings: { ...newsSettings, mandatoryReminderMinutes: 60 } },
    });
  }

  const companyLinks = [
    { title: "Benefity", url: "/stranky/benefity", icon: "Gift", sortOrder: 10 },
    { title: "Provozní řády", url: "/stranky/provozni-rad", icon: "ScrollText", sortOrder: 20 },
    { title: "Logomanuál", url: "/stranky/logomanual", icon: "Palette", sortOrder: 30 },
    { title: "Giriton", url: "/dochazka", icon: "Clock3", sortOrder: 40 },
    { title: "IT Helpdesk", url: "mailto:it-helpdesk@monetplus.cz", icon: "LifeBuoy", sortOrder: 50 },
    { title: "Kalendář akcí", url: "/kalendar", icon: "CalendarDays", sortOrder: 60 },
  ];
  for (const link of companyLinks) {
    const existing = await prisma.quickLink.findFirst({
      where: { scope: "GLOBAL", title: link.title },
    });
    if (existing) {
      await prisma.quickLink.update({
        where: { id: existing.id },
        data: {
          url: link.url,
          icon: link.icon,
          isForced: true,
          sortOrder: link.sortOrder,
          userId: null,
        },
      });
    } else {
      await prisma.quickLink.create({
        data: {
          scope: "GLOBAL",
          userId: null,
          title: link.title,
          url: link.url,
          icon: link.icon,
          isForced: true,
          sortOrder: link.sortOrder,
        },
      });
    }
  }

  for (const userId of users.values()) {
    const existingNotification = await prisma.notification.findFirst({
      where: { userId, title: "Nový dokument v knihovně" },
    });
    if (!existingNotification) {
      await prisma.notification.create({
        data: {
          userId,
          type: "DOCUMENT",
          title: "Nový dokument v knihovně",
          body: "V knihovně je k dispozici aktualizovaný provozní dokument.",
          href: "/dokumenty",
        },
      });
    }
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

  await seedMerch({
    users,
    groups,
    uploadDir,
  });

  await seedDemoContent({
    prisma,
    authorId,
    groups,
    uploadDir,
  });
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])) >>> 0, 0);
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

function merchPlaceholderPng(rgb: [number, number, number]): Buffer {
  const width = 64;
  const height = 48;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const i = row + 1 + x * 4;
      const border = x < 4 || x >= width - 4 || y < 4 || y >= height - 4;
      raw[i] = border ? 0xff : rgb[0];
      raw[i + 1] = border ? 0xff : rgb[1];
      raw[i + 2] = border ? 0xff : rgb[2];
      raw[i + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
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

  const hoodieImage = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1.png";
  const mugImage = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2.png";
  const poloImage = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3.png";
  await writeFile(path.join(input.uploadDir, hoodieImage), merchPlaceholderPng([0x1b, 0x36, 0x5d]));
  await writeFile(path.join(input.uploadDir, mugImage), merchPlaceholderPng([0x0f, 0x5c, 0x6b]));
  await writeFile(path.join(input.uploadDir, poloImage), merchPlaceholderPng([0x2f, 0x52, 0x80]));

  const existingHoodie = await prisma.merchProduct.findUnique({ where: { slug: "firemni-mikina" } });
  if (!existingHoodie?.deletedAt) {
    const hoodie = existingHoodie
      ? await prisma.merchProduct.update({
          where: { id: existingHoodie.id },
          data: {
            name: "Firemní mikina",
            description: "Firemní mikina s kapucí. Vyberte barvu a velikost.",
            creditPrice: 1200,
            imagePath: hoodieImage,
            status: "ACTIVE",
          },
        })
      : await prisma.merchProduct.create({
          data: {
            name: "Firemní mikina",
            slug: "firemni-mikina",
            description: "Firemní mikina s kapucí. Vyberte barvu a velikost.",
            creditPrice: 1200,
            imagePath: hoodieImage,
            status: "ACTIVE",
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
  }

  const existingMug = await prisma.merchProduct.findUnique({ where: { slug: "firemni-termohrnek" } });
  if (!existingMug?.deletedAt) {
    const mug = existingMug
      ? await prisma.merchProduct.update({
          where: { id: existingMug.id },
          data: {
            name: "Firemní termohrnek",
            description: "Nerezový termohrnek s firemním logem.",
            creditPrice: 350,
            imagePath: mugImage,
            status: "ACTIVE",
          },
        })
      : await prisma.merchProduct.create({
          data: {
            name: "Firemní termohrnek",
            slug: "firemni-termohrnek",
            description: "Nerezový termohrnek s firemním logem.",
            creditPrice: 350,
            imagePath: mugImage,
            status: "ACTIVE",
          },
        });
    await prisma.contentAudience.deleteMany({ where: { entityType: "MERCH_PRODUCT", entityId: mug.id } });
    await prisma.merchProductVariant.updateMany({
      where: {
        productId: mug.id,
        OR: [{ sku: "HRNEK-DEFAULT" }, { size: null }, { color: null }],
      },
      data: { isActive: false },
    });
    for (const color of ["černá", "bílá"] as const) {
      for (const size of ["350 ml", "500 ml"] as const) {
        const sku = `HRNEK-${size.replace(/\s+/g, "")}-${color === "bílá" ? "BILA" : "CERNA"}`;
        await prisma.merchProductVariant.upsert({
          where: { sku },
          update: { productId: mug.id, size, color, isActive: true },
          create: {
            productId: mug.id,
            sku,
            size,
            color,
            stock: 12,
            isActive: true,
          },
        });
      }
    }
  }

  const existingLanyard = await prisma.merchProduct.findUnique({ where: { slug: "firemni-snurka" } });
  if (!existingLanyard?.deletedAt) {
    const lanyard = existingLanyard
      ? await prisma.merchProduct.update({
          where: { id: existingLanyard.id },
          data: {
            name: "Firemní šňůrka na krk",
            description: "Šňůrka s karabinou v univerzální velikosti UNI.",
            creditPrice: 80,
            status: "ACTIVE",
          },
        })
      : await prisma.merchProduct.create({
          data: {
            name: "Firemní šňůrka na krk",
            slug: "firemni-snurka",
            description: "Šňůrka s karabinou v univerzální velikosti UNI.",
            creditPrice: 80,
            status: "ACTIVE",
          },
        });
    await prisma.contentAudience.deleteMany({ where: { entityType: "MERCH_PRODUCT", entityId: lanyard.id } });
    for (const color of ["černá", "tmavě modrá"] as const) {
      const sku = `SNURKA-UNI-${color === "černá" ? "CERNA" : "MODRA"}`;
      await prisma.merchProductVariant.upsert({
        where: { sku },
        update: { productId: lanyard.id, size: "UNI", color, isActive: true },
        create: {
          productId: lanyard.id,
          sku,
          size: "UNI",
          color,
          stock: 40,
          isActive: true,
        },
      });
    }
  }

  const existingPolo = await prisma.merchProduct.findUnique({ where: { slug: "epa-polo-tricko" } });
  if (!existingPolo?.deletedAt) {
    const polo = existingPolo
      ? await prisma.merchProduct.update({
          where: { id: existingPolo.id },
          data: {
            name: "EPA polo tričko",
            description: "Polo tričko určené jen pro divizi EPA.",
            creditPrice: 600,
            imagePath: poloImage,
            status: "ACTIVE",
          },
        })
      : await prisma.merchProduct.create({
          data: {
            name: "EPA polo tričko",
            slug: "epa-polo-tricko",
            description: "Polo tričko určené jen pro divizi EPA.",
            creditPrice: 600,
            imagePath: poloImage,
            status: "ACTIVE",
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
