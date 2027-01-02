import { prisma } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { canAccessContent, type AccessUser } from "@/lib/permissions";
import { loadAudienceMap } from "@/lib/audience";
import { isUuid } from "@/lib/uuid";
import {
  formatPragueDate,
  formatPragueDateTime,
  pragueDateParts,
  zonedLocalToUtc,
  PRAGUE_TIME_ZONE,
} from "@/lib/prague-time";
import {
  analyticsRangeDays,
  MIN_GROUP_PRIVACY_THRESHOLD,
  type AnalyticsDeviceFilter,
  type AnalyticsRange,
} from "@/features/analytics/analytics-sanitize";
import { getAnalyticsRetentionDays } from "@/features/analytics/analytics-retention";

export type AnalyticsSummary = {
  totalPageViews: number;
  uniqueUsers: number;
  uniqueSessions: number;
  dau: number;
  wau: number;
  mau: number;
  avgDurationSeconds: number;
  avgPagesPerSession: number;
  totalClicks: number;
  totalDocOpens: number;
  totalDocDownloads: number;
  totalSearches: number;
  totalChatQueries: number;
};

export type AnalyticsTimeSeriesPoint = {
  date: string;
  label: string;
  views: number;
  uniqueUsers: number;
  sessions: number;
};

export type AnalyticsDeviceItem = {
  device: "desktop" | "tablet" | "mobile" | "unknown";
  label: string;
  views: number;
  sharePct: number;
};

export type AnalyticsPageStat = {
  path: string;
  title: string;
  views: number;
  uniqueUsers: number;
  avgDurationSeconds: number;
  bounceRatePct: number;
};

export type AnalyticsTransition = {
  fromPath: string;
  fromTitle: string;
  toPath: string;
  toTitle: string;
  count: number;
};

export type AnalyticsEntryPage = {
  path: string;
  title: string;
  sessions: number;
  sharePct: number;
};

export type AnalyticsClickStat = {
  targetLabel: string;
  targetType: string;
  targetTypeLabel: string;
  count: number;
};

export type AnalyticsDocumentStat = {
  path: string;
  title: string;
  opens: number;
  downloads: number;
  total: number;
};

export type AnalyticsSearchStat = {
  query: string;
  count: number;
  avgResults: number;
};

export type AnalyticsZeroSearchStat = {
  query: string;
  count: number;
};

export type AnalyticsUnreadItem = {
  type: "article" | "page" | "document";
  typeLabel: string;
  title: string;
  href: string;
  publishedAt: string | null;
};

export type AnalyticsContentHealth = {
  unreadArticlesCount: number;
  totalPublishedArticles: number;
  unreadPagesCount: number;
  totalPublishedPages: number;
  unreadDocumentsCount: number;
  totalPublishedDocuments: number;
  unreadItems: AnalyticsUnreadItem[];
};

export type AnalyticsGroupActivity = {
  code: string;
  name: string;
  activeUsers: number;
  views: number;
  sessions: number;
  docDownloads: number;
  chatQueries: number;
};

export type AnalyticsToolsAndTeams = {
  chatbot: {
    totalQueries: number;
    uniqueUsers: number;
    okCount: number;
    piiBlockedCount: number;
    rateLimitedCount: number;
    errorCount: number;
    citationClicks: number;
  };
  polls: {
    publishedPollsCount: number;
    votesInPeriod: number;
    uniqueVotersInPeriod: number;
  };
  mandatoryReads: {
    mandatoryArticlesCount: number;
    avgConfirmationRatePct: number;
    confirmedTotal: number;
    expectedTotal: number;
  };
  divisions: AnalyticsGroupActivity[];
  locations: AnalyticsGroupActivity[];
  hiddenDivisionsCount: number;
  hiddenLocationsCount: number;
  privacyThreshold: number;
};

export type AnalyticsReport = {
  range: AnalyticsRange;
  device: AnalyticsDeviceFilter;
  generatedAt: string;
  retentionDays: number;
  summary: AnalyticsSummary;
  timeSeries: AnalyticsTimeSeriesPoint[];
  deviceBreakdown: AnalyticsDeviceItem[];
  topPages: AnalyticsPageStat[];
  transitions: AnalyticsTransition[];
  entryPages: AnalyticsEntryPage[];
  topClicks: AnalyticsClickStat[];
  topDocuments: AnalyticsDocumentStat[];
  topSearches: AnalyticsSearchStat[];
  zeroResultSearches: AnalyticsZeroSearchStat[];
  contentHealth: AnalyticsContentHealth;
  toolsAndTeams: AnalyticsToolsAndTeams;
};

const STATIC_PATH_TITLES: Record<string, string> = {
  "/": "Domů",
  "/aktuality": "Aktuality",
  "/stranky": "Stránky",
  "/dokumenty": "Knihovna dokumentů",
  "/formulare": "Formuláře",
  "/lide": "Adresář lidí",
  "/lide/organizace": "Organizační struktura",
  "/dochazka": "Docházka",
  "/kalendar": "Kalendář",
  "/merch": "Firemní merch",
  "/merch/moje-objednavky": "Moje objednávky merche",
  "/asistent": "AI Chatbot",
  "/napoveda": "Nápověda",
  "/profil": "Můj profil",
  "/nastaveni-uctu": "Nastavení účtu",
  "/vyhledavani": "Vyhledávání",
  "/sprava/rychle-odkazy": "Správa rychlých odkazů",
  "/sprava/aktuality": "Správa aktualit",
  "/sprava/povinne-cteni": "Správa povinného čtení",
  "/sprava/stranky": "Správa stránek",
  "/sprava/dokumenty": "Správa dokumentů",
  "/sprava/formulare": "Správa formulářů",
  "/sprava/lide": "Správa lidí",
  "/sprava/dochazka": "Správa docházky",
  "/sprava/kalendar": "Správa kalendáře",
  "/sprava/merch": "Správa merche",
  "/sprava/kategorie": "Správa kategorií",
  "/sprava/stitky": "Správa štítků",
  "/nastaveni/moduly": "Nastavení modulů",
  "/nastaveni/vzhled": "Nastavení vzhledu",
  "/nastaveni/domov": "Nastavení domovské stránky",
  "/nastaveni/povinne-cteni": "Nastavení povinného čtení",
  "/nastaveni/chatbot": "Nastavení AI chatbota",
  "/nastaveni/uzivatele": "Uživatelé a oprávnění",
  "/nastaveni/integrace": "Integrace",
  "/nastaveni/audit": "Audit a logy",
};

const TARGET_TYPE_LABELS: Record<string, string> = {
  QUICK_LINK: "Rychlý odkaz",
  NAV: "Navigace",
  DOCUMENT: "Dokument",
  ARTICLE: "Aktualita",
  PAGE: "Stránka",
  CHAT_CITATION: "Citace v AI chatu",
  POLL: "Anketa",
  SEARCH: "Vyhledávání",
  CHAT: "AI Chatbot",
};

const DEVICE_LABELS: Record<"desktop" | "tablet" | "mobile" | "unknown", string> = {
  desktop: "Desktop",
  tablet: "Tablet",
  mobile: "Mobil",
  unknown: "Neznámé",
};

function pragueDayKey(date: Date): string {
  const parts = pragueDateParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function buildPragueDateAxis(days: number, now: Date): Array<{ date: string; label: string }> {
  const todayParts = pragueDateParts(now);
  const endUtc = Date.UTC(
    Number(todayParts.year),
    Number(todayParts.month) - 1,
    Number(todayParts.day),
  );
  const result: Array<{ date: string; label: string }> = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const d = new Date(endUtc - offset * 24 * 60 * 60 * 1000);
    const y = String(d.getUTCFullYear());
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    result.push({
      date: `${y}-${m}-${day}`,
      label: `${day}.${m}.`,
    });
  }
  return result;
}

function startOfPragueDayDaysAgo(days: number, now: Date): Date {
  const todayParts = pragueDateParts(now);
  const anchorUtc = Date.UTC(
    Number(todayParts.year),
    Number(todayParts.month) - 1,
    Number(todayParts.day),
  );
  const startDay = new Date(anchorUtc - (days - 1) * 24 * 60 * 60 * 1000);
  return zonedLocalToUtc(
    startDay.getUTCFullYear(),
    startDay.getUTCMonth() + 1,
    startDay.getUTCDate(),
    0,
    0,
    0,
    PRAGUE_TIME_ZONE,
  );
}

function buildDeviceWhere(device: AnalyticsDeviceFilter): { deviceType?: string } {
  if (device === "desktop") {
    return { deviceType: "desktop" };
  }
  if (device === "mobile") {
    return { deviceType: "mobile" };
  }
  return {};
}

async function resolvePathTitles(paths: Iterable<string>): Promise<Map<string, string>> {
  const uniquePaths = Array.from(new Set(paths));
  const titleMap = new Map<string, string>();

  const pageSlugs: string[] = [];
  const articleSlugs: string[] = [];
  const documentIds: string[] = [];
  const formSlugs: string[] = [];
  const merchSlugs: string[] = [];

  for (const path of uniquePaths) {
    const staticTitle = STATIC_PATH_TITLES[path];
    if (staticTitle) {
      titleMap.set(path, staticTitle);
      continue;
    }
    if (path.startsWith("/stranky/")) {
      const slug = path.slice("/stranky/".length);
      if (slug && !slug.includes("/")) {
        pageSlugs.push(slug);
      }
    } else if (path.startsWith("/aktuality/")) {
      const slug = path.slice("/aktuality/".length);
      if (slug && !slug.includes("/")) {
        articleSlugs.push(slug);
      }
    } else if (path.startsWith("/dokumenty/")) {
      const id = path.slice("/dokumenty/".length);
      if (isUuid(id)) {
        documentIds.push(id);
      }
    } else if (path.startsWith("/formulare/")) {
      const slug = path.slice("/formulare/".length);
      if (slug && !slug.includes("/")) {
        formSlugs.push(slug);
      }
    } else if (path.startsWith("/merch/")) {
      const slug = path.slice("/merch/".length);
      if (slug && !slug.includes("/") && slug !== "moje-objednavky") {
        merchSlugs.push(slug);
      }
    }
  }

  const [pages, articles, documents, forms, products] = await Promise.all([
    pageSlugs.length > 0
      ? prisma.page.findMany({
          where: { slug: { in: pageSlugs } },
          select: { slug: true, title: true },
        })
      : Promise.resolve([]),
    articleSlugs.length > 0
      ? prisma.article.findMany({
          where: { slug: { in: articleSlugs } },
          select: { slug: true, title: true },
        })
      : Promise.resolve([]),
    documentIds.length > 0
      ? prisma.document.findMany({
          where: { id: { in: documentIds } },
          select: { id: true, title: true },
        })
      : Promise.resolve([]),
    formSlugs.length > 0
      ? prisma.formDefinition.findMany({
          where: { slug: { in: formSlugs } },
          select: { slug: true, title: true },
        })
      : Promise.resolve([]),
    merchSlugs.length > 0
      ? prisma.merchProduct.findMany({
          where: { slug: { in: merchSlugs } },
          select: { slug: true, name: true },
        })
      : Promise.resolve([]),
  ]);

  for (const page of pages) {
    titleMap.set(`/stranky/${page.slug}`, page.title);
  }
  for (const article of articles) {
    titleMap.set(`/aktuality/${article.slug}`, article.title);
  }
  for (const doc of documents) {
    titleMap.set(`/dokumenty/${doc.id}`, doc.title);
  }
  for (const form of forms) {
    titleMap.set(`/formulare/${form.slug}`, form.title);
  }
  for (const product of products) {
    titleMap.set(`/merch/${product.slug}`, product.name);
  }

  for (const path of uniquePaths) {
    if (!titleMap.has(path)) {
      titleMap.set(path, path);
    }
  }

  return titleMap;
}

async function computeMandatoryReadSummary(): Promise<{
  mandatoryArticlesCount: number;
  avgConfirmationRatePct: number;
  confirmedTotal: number;
  expectedTotal: number;
}> {
  const [mandatoryArticles, activeUsers] = await Promise.all([
    prisma.article.findMany({
      where: {
        isMandatory: true,
        status: "PUBLISHED",
        deletedAt: null,
      },
      select: {
        id: true,
        version: true,
        status: true,
        receipts: {
          select: { userId: true, articleVersion: true },
        },
      },
    }),
    prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        role: true,
        isActive: true,
        groups: {
          select: {
            group: { select: { category: true, code: true, isActive: true } },
          },
        },
      },
    }),
  ]);

  if (mandatoryArticles.length === 0) {
    return {
      mandatoryArticlesCount: 0,
      avgConfirmationRatePct: 0,
      confirmedTotal: 0,
      expectedTotal: 0,
    };
  }

  const audiences = await loadAudienceMap(
    "ARTICLE",
    mandatoryArticles.map((article) => article.id),
  );

  const accessUsers: AccessUser[] = activeUsers.map((u) => ({
    id: u.id,
    role: u.role,
    isActive: u.isActive,
    groups: u.groups.map((ug) => ({
      category: ug.group.category,
      code: ug.group.code,
      isActive: ug.group.isActive,
    })),
  }));

  let confirmedTotal = 0;
  let expectedTotal = 0;
  let rateSum = 0;
  let articlesWithAudience = 0;

  for (const article of mandatoryArticles) {
    const targetGroups = audiences.get(article.id) ?? [];
    const expectedIds = new Set<string>();
    for (const user of accessUsers) {
      const allowed =
        canAccessContent({
          user,
          targetGroups,
          moduleEnabled: true,
          status: article.status,
          view: "reader",
          moduleKey: "news",
        }) === "ALLOW";
      if (allowed) {
        expectedIds.add(user.id);
      }
    }

    const confirmedIds = new Set<string>();
    for (const receipt of article.receipts) {
      if (receipt.articleVersion === article.version && expectedIds.has(receipt.userId)) {
        confirmedIds.add(receipt.userId);
      }
    }

    expectedTotal += expectedIds.size;
    confirmedTotal += confirmedIds.size;
    if (expectedIds.size > 0) {
      rateSum += (confirmedIds.size / expectedIds.size) * 100;
      articlesWithAudience += 1;
    }
  }

  return {
    mandatoryArticlesCount: mandatoryArticles.length,
    avgConfirmationRatePct:
      articlesWithAudience > 0 ? Math.round(rateSum / articlesWithAudience) : 0,
    confirmedTotal,
    expectedTotal,
  };
}

export async function getAnalyticsReport(input: {
  range: AnalyticsRange;
  device: AnalyticsDeviceFilter;
  now?: Date;
}): Promise<AnalyticsReport> {
  const now = input.now ?? new Date();
  const days = analyticsRangeDays(input.range);
  const startDate = startOfPragueDayDaysAgo(days, now);
  const dauStart = startOfPragueDayDaysAgo(1, now);
  const wauStart = startOfPragueDayDaysAgo(7, now);
  const mauStart = startOfPragueDayDaysAgo(30, now);
  const deviceWhere = buildDeviceWhere(input.device);

  const [
    events,
    dauUsers,
    wauUsers,
    mauUsers,
    publishedArticles,
    publishedPages,
    publishedDocuments,
    publishedPollsCount,
    pollVotesInPeriod,
    mandatoryReads,
  ] = await Promise.all([
    prisma.analyticsEvent.findMany({
      where: {
        createdAt: { gte: startDate, lte: now },
        ...deviceWhere,
      },
      orderBy: { createdAt: "asc" },
      select: {
        eventType: true,
        sessionHash: true,
        userId: true,
        path: true,
        referrerPath: true,
        targetLabel: true,
        targetType: true,
        durationSeconds: true,
        resultCount: true,
        deviceType: true,
        createdAt: true,
      },
    }),
    prisma.analyticsEvent.findMany({
      where: {
        createdAt: { gte: dauStart, lte: now },
        userId: { not: null },
        ...deviceWhere,
      },
      distinct: ["userId"],
      select: { userId: true },
    }),
    prisma.analyticsEvent.findMany({
      where: {
        createdAt: { gte: wauStart, lte: now },
        userId: { not: null },
        ...deviceWhere,
      },
      distinct: ["userId"],
      select: { userId: true },
    }),
    prisma.analyticsEvent.findMany({
      where: {
        createdAt: { gte: mauStart, lte: now },
        userId: { not: null },
        ...deviceWhere,
      },
      distinct: ["userId"],
      select: { userId: true },
    }),
    prisma.article.findMany({
      where: { status: "PUBLISHED", deletedAt: null },
      orderBy: { publishedAt: "desc" },
      select: { id: true, slug: true, title: true, publishedAt: true },
    }),
    prisma.page.findMany({
      where: { status: "PUBLISHED", deletedAt: null },
      orderBy: { publishedAt: "desc" },
      select: { id: true, slug: true, title: true, publishedAt: true },
    }),
    prisma.document.findMany({
      where: { status: "PUBLISHED", deletedAt: null },
      orderBy: { publishedAt: "desc" },
      select: { id: true, title: true, publishedAt: true },
    }),
    prisma.poll.count({
      where: { status: "PUBLISHED", deletedAt: null },
    }),
    prisma.pollVote.findMany({
      where: { createdAt: { gte: startDate, lte: now } },
      select: { userId: true },
    }),
    computeMandatoryReadSummary(),
  ]);

  // Základní agregace přes události v období
  const allUniqueUsers = new Set<string>();
  const allSessions = new Set<string>();

  let totalPageViews = 0;
  let totalClicks = 0;
  let totalDocOpens = 0;
  let totalDocDownloads = 0;
  let totalSearches = 0;
  let totalChatQueries = 0;
  let durationSum = 0;
  let durationCount = 0;

  // Denní osa (Europe/Prague)
  const dateAxis = buildPragueDateAxis(days, now);
  const dailyMap = new Map<
    string,
    { views: number; users: Set<string>; sessions: Set<string> }
  >();
  for (const day of dateAxis) {
    dailyMap.set(day.date, { views: 0, users: new Set(), sessions: new Set() });
  }

  // Podíl zařízení (počítáno z PAGE_VIEW)
  const deviceCounts: Record<"desktop" | "tablet" | "mobile" | "unknown", number> = {
    desktop: 0,
    tablet: 0,
    mobile: 0,
    unknown: 0,
  };

  // Stránky
  const pageViewsByPath = new Map<
    string,
    { views: number; users: Set<string>; durationSum: number; durationCount: number }
  >();
  const sessionPageViews = new Map<string, string[]>();

  // Přechody odkud -> kam
  const transitionCounts = new Map<string, { fromPath: string; toPath: string; count: number }>();

  // Kliknutí
  const clickCounts = new Map<string, { targetLabel: string; targetType: string; count: number }>();

  // Dokumenty
  const docStats = new Map<
    string,
    { path: string; fallbackTitle: string; opens: number; downloads: number }
  >();

  // Vyhledávání
  const searchStats = new Map<
    string,
    { count: number; resultsSum: number; resultsCount: number; zeroCount: number }
  >();

  // AI Chatbot
  const chatUsers = new Set<string>();
  let chatOkCount = 0;
  let chatPiiBlockedCount = 0;
  let chatRateLimitedCount = 0;
  let chatErrorCount = 0;
  let chatCitationClicks = 0;

  // Uživatelská aktivita (pro agregaci po divizích a lokacích — nikdy nevracíme seznam jednotlivců!)
  const userActivity = new Map<
    string,
    { views: number; sessions: Set<string>; docDownloads: number; chatQueries: number }
  >();

  const touchedPaths = new Set<string>();
  const touchedDocPaths = new Set<string>();

  for (const ev of events) {
    if (ev.userId) {
      allUniqueUsers.add(ev.userId);
      let ua = userActivity.get(ev.userId);
      if (!ua) {
        ua = { views: 0, sessions: new Set(), docDownloads: 0, chatQueries: 0 };
        userActivity.set(ev.userId, ua);
      }
      ua.sessions.add(ev.sessionHash);
      if (ev.eventType === "PAGE_VIEW") {
        ua.views += 1;
      } else if (ev.eventType === "DOC_DOWNLOAD" || ev.eventType === "DOC_OPEN") {
        ua.docDownloads += 1;
      } else if (ev.eventType === "CHAT_QUERY") {
        ua.chatQueries += 1;
      }
    }
    allSessions.add(ev.sessionHash);

    const dayKey = pragueDayKey(ev.createdAt);
    const dayBucket = dailyMap.get(dayKey);
    if (dayBucket) {
      dayBucket.sessions.add(ev.sessionHash);
      if (ev.userId) {
        dayBucket.users.add(ev.userId);
      }
    }

    if (ev.eventType === "PAGE_VIEW") {
      totalPageViews += 1;
      touchedPaths.add(ev.path);

      if (dayBucket) {
        dayBucket.views += 1;
      }

      if (ev.deviceType === "desktop" || ev.deviceType === "tablet" || ev.deviceType === "mobile") {
        deviceCounts[ev.deviceType] += 1;
      } else {
        deviceCounts.unknown += 1;
      }

      let pageStat = pageViewsByPath.get(ev.path);
      if (!pageStat) {
        pageStat = { views: 0, users: new Set(), durationSum: 0, durationCount: 0 };
        pageViewsByPath.set(ev.path, pageStat);
      }
      pageStat.views += 1;
      if (ev.userId) {
        pageStat.users.add(ev.userId);
      }

      let seq = sessionPageViews.get(ev.sessionHash);
      if (!seq) {
        seq = [];
        sessionPageViews.set(ev.sessionHash, seq);
      }
      seq.push(ev.path);

      if (ev.referrerPath && ev.referrerPath !== ev.path) {
        const key = `${ev.referrerPath}→${ev.path}`;
        const existing = transitionCounts.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          transitionCounts.set(key, {
            fromPath: ev.referrerPath,
            toPath: ev.path,
            count: 1,
          });
        }
      }
    } else if (ev.eventType === "PAGE_LEAVE") {
      if (typeof ev.durationSeconds === "number" && ev.durationSeconds >= 0) {
        durationSum += ev.durationSeconds;
        durationCount += 1;
        const pageStat = pageViewsByPath.get(ev.path);
        if (pageStat) {
          pageStat.durationSum += ev.durationSeconds;
          pageStat.durationCount += 1;
        } else {
          pageViewsByPath.set(ev.path, {
            views: 0,
            users: new Set(),
            durationSum: ev.durationSeconds,
            durationCount: 1,
          });
        }
      }
    } else if (ev.eventType === "CLICK") {
      totalClicks += 1;
      if (ev.targetType === "CHAT_CITATION") {
        chatCitationClicks += 1;
      }
      if (ev.targetLabel) {
        const targetType = ev.targetType ?? "NAV";
        const key = `${targetType}::${ev.targetLabel}`;
        const existing = clickCounts.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          clickCounts.set(key, {
            targetLabel: ev.targetLabel,
            targetType,
            count: 1,
          });
        }
      }
    } else if (ev.eventType === "DOC_OPEN" || ev.eventType === "DOC_DOWNLOAD") {
      touchedDocPaths.add(ev.path);
      if (ev.eventType === "DOC_OPEN") {
        totalDocOpens += 1;
      } else {
        totalDocDownloads += 1;
      }
      const existing = docStats.get(ev.path) ?? {
        path: ev.path,
        fallbackTitle: ev.targetLabel ?? ev.path,
        opens: 0,
        downloads: 0,
      };
      if (ev.eventType === "DOC_OPEN") {
        existing.opens += 1;
      } else {
        existing.downloads += 1;
      }
      if (ev.targetLabel && existing.fallbackTitle === ev.path) {
        existing.fallbackTitle = ev.targetLabel;
      }
      docStats.set(ev.path, existing);
    } else if (ev.eventType === "SEARCH") {
      totalSearches += 1;
      const query = ev.targetLabel?.trim();
      if (query) {
        const existing = searchStats.get(query) ?? {
          count: 0,
          resultsSum: 0,
          resultsCount: 0,
          zeroCount: 0,
        };
        existing.count += 1;
        if (typeof ev.resultCount === "number") {
          existing.resultsSum += ev.resultCount;
          existing.resultsCount += 1;
          if (ev.resultCount === 0) {
            existing.zeroCount += 1;
          }
        }
        searchStats.set(query, existing);
      }
    } else if (ev.eventType === "CHAT_QUERY") {
      totalChatQueries += 1;
      if (ev.userId) {
        chatUsers.add(ev.userId);
      }
      const status = ev.targetLabel ?? "ok";
      if (status === "pii_blocked") {
        chatPiiBlockedCount += 1;
      } else if (status === "rate_limited") {
        chatRateLimitedCount += 1;
      } else if (status === "error") {
        chatErrorCount += 1;
      } else {
        chatOkCount += 1;
      }
    }
  }

  // Vstupní stránky a míra okamžitého odchodu (bounce rate)
  const entryCounts = new Map<string, { sessions: number; bounced: number }>();
  let totalEntrySessions = 0;
  for (const seq of sessionPageViews.values()) {
    const firstPath = seq[0];
    if (!firstPath) {
      continue;
    }
    totalEntrySessions += 1;
    const entry = entryCounts.get(firstPath) ?? { sessions: 0, bounced: 0 };
    entry.sessions += 1;
    if (seq.length === 1) {
      entry.bounced += 1;
    }
    entryCounts.set(firstPath, entry);
  }

  // Přeložení cest na lidsky čitelné názvy
  const pathsToResolve = new Set<string>();
  for (const path of pageViewsByPath.keys()) {
    pathsToResolve.add(path);
  }
  for (const tr of transitionCounts.values()) {
    pathsToResolve.add(tr.fromPath);
    pathsToResolve.add(tr.toPath);
  }
  for (const path of entryCounts.keys()) {
    pathsToResolve.add(path);
  }
  for (const path of docStats.keys()) {
    pathsToResolve.add(path);
  }
  const titleMap = await resolvePathTitles(pathsToResolve);

  const topPages: AnalyticsPageStat[] = Array.from(pageViewsByPath.entries())
    .filter(([, stat]) => stat.views > 0)
    .map(([path, stat]) => {
      const entry = entryCounts.get(path);
      const bounceRatePct =
        entry && entry.sessions > 0 ? Math.round((entry.bounced / entry.sessions) * 100) : 0;
      return {
        path,
        title: titleMap.get(path) ?? path,
        views: stat.views,
        uniqueUsers: stat.users.size,
        avgDurationSeconds:
          stat.durationCount > 0 ? Math.round(stat.durationSum / stat.durationCount) : 0,
        bounceRatePct,
      };
    })
    .sort((a, b) => b.views - a.views || a.path.localeCompare(b.path, "cs"))
    .slice(0, 100);

  const transitions: AnalyticsTransition[] = Array.from(transitionCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 15)
    .map((item) => ({
      fromPath: item.fromPath,
      fromTitle: titleMap.get(item.fromPath) ?? item.fromPath,
      toPath: item.toPath,
      toTitle: titleMap.get(item.toPath) ?? item.toPath,
      count: item.count,
    }));

  const entryPages: AnalyticsEntryPage[] = Array.from(entryCounts.entries())
    .sort((a, b) => b[1].sessions - a[1].sessions)
    .slice(0, 10)
    .map(([path, stat]) => ({
      path,
      title: titleMap.get(path) ?? path,
      sessions: stat.sessions,
      sharePct:
        totalEntrySessions > 0 ? Math.round((stat.sessions / totalEntrySessions) * 100) : 0,
    }));

  const topClicks: AnalyticsClickStat[] = Array.from(clickCounts.values())
    .sort((a, b) => b.count - a.count || a.targetLabel.localeCompare(b.targetLabel, "cs"))
    .slice(0, 20)
    .map((item) => ({
      targetLabel: item.targetLabel,
      targetType: item.targetType,
      targetTypeLabel: TARGET_TYPE_LABELS[item.targetType] ?? item.targetType,
      count: item.count,
    }));

  const topDocuments: AnalyticsDocumentStat[] = Array.from(docStats.values())
    .map((item) => ({
      path: item.path,
      title:
        titleMap.get(item.path) && titleMap.get(item.path) !== item.path
          ? titleMap.get(item.path)!
          : item.fallbackTitle,
      opens: item.opens,
      downloads: item.downloads,
      total: item.opens + item.downloads,
    }))
    .sort((a, b) => b.total - a.total || a.title.localeCompare(b.title, "cs"))
    .slice(0, 20);

  const topSearches: AnalyticsSearchStat[] = Array.from(searchStats.entries())
    .map(([query, stat]) => ({
      query,
      count: stat.count,
      avgResults:
        stat.resultsCount > 0 ? Math.round((stat.resultsSum / stat.resultsCount) * 10) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count || a.query.localeCompare(b.query, "cs"))
    .slice(0, 20);

  const zeroResultSearches: AnalyticsZeroSearchStat[] = Array.from(searchStats.entries())
    .filter(([, stat]) => stat.zeroCount > 0)
    .map(([query, stat]) => ({
      query,
      count: stat.zeroCount,
    }))
    .sort((a, b) => b.count - a.count || a.query.localeCompare(b.query, "cs"))
    .slice(0, 20);

  // Nečtený obsah v daném období
  const unreadArticles = publishedArticles.filter(
    (article) => !touchedPaths.has(`/aktuality/${article.slug}`),
  );
  const unreadPages = publishedPages.filter(
    (page) => !touchedPaths.has(`/stranky/${page.slug}`),
  );
  const unreadDocuments = publishedDocuments.filter(
    (doc) => !touchedDocPaths.has(`/dokumenty/${doc.id}`) && !touchedPaths.has(`/dokumenty/${doc.id}`),
  );

  const unreadItems: AnalyticsUnreadItem[] = [
    ...unreadArticles.map((item) => ({
      type: "article" as const,
      typeLabel: "Aktualita",
      title: item.title,
      href: `/aktuality/${item.slug}`,
      publishedAt: item.publishedAt ? formatPragueDate(item.publishedAt) : null,
      sortTs: item.publishedAt?.getTime() ?? 0,
    })),
    ...unreadPages.map((item) => ({
      type: "page" as const,
      typeLabel: "Stránka",
      title: item.title,
      href: `/stranky/${item.slug}`,
      publishedAt: item.publishedAt ? formatPragueDate(item.publishedAt) : null,
      sortTs: item.publishedAt?.getTime() ?? 0,
    })),
    ...unreadDocuments.map((item) => ({
      type: "document" as const,
      typeLabel: "Dokument",
      title: item.title,
      href: `/dokumenty#${item.id}`,
      publishedAt: item.publishedAt ? formatPragueDate(item.publishedAt) : null,
      sortTs: item.publishedAt?.getTime() ?? 0,
    })),
  ]
    .sort((a, b) => b.sortTs - a.sortTs || a.title.localeCompare(b.title, "cs"))
    .slice(0, 30)
    .map((item) => ({
      type: item.type,
      typeLabel: item.typeLabel,
      title: item.title,
      href: item.href,
      publishedAt: item.publishedAt,
    }));

  // Agregace podle divizí a lokací s ochranou soukromí (>= 3 aktivní uživatelé)
  const activeUserIds = Array.from(userActivity.keys());
  const userGroups =
    activeUserIds.length > 0
      ? await prisma.userGroup.findMany({
          where: {
            userId: { in: activeUserIds },
            group: {
              isActive: true,
              category: { in: ["division", "location"] },
            },
          },
          select: {
            userId: true,
            group: { select: { category: true, code: true, name: true } },
          },
        })
      : [];

  type GroupAgg = {
    code: string;
    name: string;
    users: Set<string>;
    views: number;
    sessions: Set<string>;
    docDownloads: number;
    chatQueries: number;
  };
  const divisionAgg = new Map<string, GroupAgg>();
  const locationAgg = new Map<string, GroupAgg>();

  for (const ug of userGroups) {
    const ua = userActivity.get(ug.userId);
    if (!ua) {
      continue;
    }
    const targetMap = ug.group.category === "division" ? divisionAgg : locationAgg;
    let bucket = targetMap.get(ug.group.code);
    if (!bucket) {
      bucket = {
        code: ug.group.code,
        name: ug.group.name,
        users: new Set(),
        views: 0,
        sessions: new Set(),
        docDownloads: 0,
        chatQueries: 0,
      };
      targetMap.set(ug.group.code, bucket);
    }
    if (!bucket.users.has(ug.userId)) {
      bucket.users.add(ug.userId);
      bucket.views += ua.views;
      bucket.docDownloads += ua.docDownloads;
      bucket.chatQueries += ua.chatQueries;
      for (const s of ua.sessions) {
        bucket.sessions.add(s);
      }
    }
  }

  const buildGroupList = (
    map: Map<string, GroupAgg>,
  ): { visible: AnalyticsGroupActivity[]; hiddenCount: number } => {
    const visible: AnalyticsGroupActivity[] = [];
    let hiddenCount = 0;
    for (const bucket of map.values()) {
      if (bucket.users.size >= MIN_GROUP_PRIVACY_THRESHOLD) {
        visible.push({
          code: bucket.code,
          name: bucket.name,
          activeUsers: bucket.users.size,
          views: bucket.views,
          sessions: bucket.sessions.size,
          docDownloads: bucket.docDownloads,
          chatQueries: bucket.chatQueries,
        });
      } else if (bucket.users.size > 0) {
        hiddenCount += 1;
      }
    }
    visible.sort((a, b) => b.activeUsers - a.activeUsers || b.views - a.views);
    return { visible, hiddenCount };
  };

  const divisionsResult = buildGroupList(divisionAgg);
  const locationsResult = buildGroupList(locationAgg);

  const timeSeries: AnalyticsTimeSeriesPoint[] = dateAxis.map((day) => {
    const bucket = dailyMap.get(day.date);
    return {
      date: day.date,
      label: day.label,
      views: bucket?.views ?? 0,
      uniqueUsers: bucket?.users.size ?? 0,
      sessions: bucket?.sessions.size ?? 0,
    };
  });

  const deviceKeys: Array<"desktop" | "tablet" | "mobile" | "unknown"> =
    deviceCounts.unknown > 0
      ? ["desktop", "tablet", "mobile", "unknown"]
      : ["desktop", "tablet", "mobile"];
  const deviceBreakdown: AnalyticsDeviceItem[] = deviceKeys.map((device) => ({
    device,
    label: DEVICE_LABELS[device],
    views: deviceCounts[device],
    sharePct:
      totalPageViews > 0 ? Math.round((deviceCounts[device] / totalPageViews) * 100) : 0,
  }));

  const uniquePollVoters = new Set(pollVotesInPeriod.map((vote) => vote.userId));

  const summary: AnalyticsSummary = {
    totalPageViews,
    uniqueUsers: allUniqueUsers.size,
    uniqueSessions: allSessions.size,
    dau: dauUsers.length,
    wau: wauUsers.length,
    mau: mauUsers.length,
    avgDurationSeconds: durationCount > 0 ? Math.round(durationSum / durationCount) : 0,
    avgPagesPerSession:
      allSessions.size > 0 ? Math.round((totalPageViews / allSessions.size) * 10) / 10 : 0,
    totalClicks,
    totalDocOpens,
    totalDocDownloads,
    totalSearches,
    totalChatQueries,
  };

  return {
    range: input.range,
    device: input.device,
    generatedAt: formatPragueDateTime(now),
    retentionDays: getAnalyticsRetentionDays(),
    summary,
    timeSeries,
    deviceBreakdown,
    topPages,
    transitions,
    entryPages,
    topClicks,
    topDocuments,
    topSearches,
    zeroResultSearches,
    contentHealth: {
      unreadArticlesCount: unreadArticles.length,
      totalPublishedArticles: publishedArticles.length,
      unreadPagesCount: unreadPages.length,
      totalPublishedPages: publishedPages.length,
      unreadDocumentsCount: unreadDocuments.length,
      totalPublishedDocuments: publishedDocuments.length,
      unreadItems,
    },
    toolsAndTeams: {
      chatbot: {
        totalQueries: totalChatQueries,
        uniqueUsers: chatUsers.size,
        okCount: chatOkCount,
        piiBlockedCount: chatPiiBlockedCount,
        rateLimitedCount: chatRateLimitedCount,
        errorCount: chatErrorCount,
        citationClicks: chatCitationClicks,
      },
      polls: {
        publishedPollsCount,
        votesInPeriod: pollVotesInPeriod.length,
        uniqueVotersInPeriod: uniquePollVoters.size,
      },
      mandatoryReads,
      divisions: divisionsResult.visible,
      locations: locationsResult.visible,
      hiddenDivisionsCount: divisionsResult.hiddenCount,
      hiddenLocationsCount: locationsResult.hiddenCount,
      privacyThreshold: MIN_GROUP_PRIVACY_THRESHOLD,
    },
  };
}

export async function exportAnalyticsCsv(input: {
  range: AnalyticsRange;
  device: AnalyticsDeviceFilter;
  now?: Date;
}): Promise<string> {
  const report = await getAnalyticsReport(input);
  const headers = [
    "Sekce",
    "Položka",
    "Detail / Cesta",
    "Hodnota 1",
    "Hodnota 2",
    "Hodnota 3",
    "Poznámka",
  ];
  const rows: string[][] = [];

  rows.push([
    "Souhrn",
    "Období a filtr",
    `${report.range} / ${report.device}`,
    report.generatedAt,
    "",
    "",
    "Časové pásmo Europe/Prague (pouze agregovaná data)",
  ]);
  rows.push(["Souhrn", "Celková zobrazení", "", String(report.summary.totalPageViews), "", "", ""]);
  rows.push(["Souhrn", "Unikátní uživatelé", "", String(report.summary.uniqueUsers), "", "", ""]);
  rows.push(["Souhrn", "Unikátní relace", "", String(report.summary.uniqueSessions), "", "", ""]);
  rows.push([
    "Souhrn",
    "DAU / WAU / MAU",
    "",
    String(report.summary.dau),
    String(report.summary.wau),
    String(report.summary.mau),
    "Denní / týdenní / měsíční aktivní uživatelé",
  ]);
  rows.push([
    "Souhrn",
    "Průměrná doba na stránce (s)",
    "",
    String(report.summary.avgDurationSeconds),
    "",
    "",
    "",
  ]);
  rows.push([
    "Souhrn",
    "Průměrný počet stránek na relaci",
    "",
    String(report.summary.avgPagesPerSession),
    "",
    "",
    "",
  ]);
  rows.push([
    "Souhrn",
    "Dokumenty (otevření / stažení)",
    "",
    String(report.summary.totalDocOpens),
    String(report.summary.totalDocDownloads),
    "",
    "",
  ]);
  rows.push([
    "Souhrn",
    "Vyhledávání / AI dotazy / Kliknutí",
    "",
    String(report.summary.totalSearches),
    String(report.summary.totalChatQueries),
    String(report.summary.totalClicks),
    "",
  ]);

  for (const point of report.timeSeries) {
    rows.push([
      "Časová řada",
      point.date,
      point.label,
      String(point.views),
      String(point.uniqueUsers),
      String(point.sessions),
      "zobrazení / uživatelé / relace",
    ]);
  }

  for (const page of report.topPages) {
    rows.push([
      "Stránky",
      page.title,
      page.path,
      String(page.views),
      String(page.uniqueUsers),
      String(page.avgDurationSeconds),
      `bounce ${page.bounceRatePct} %`,
    ]);
  }

  for (const tr of report.transitions) {
    rows.push([
      "Toky (odkud → kam)",
      `${tr.fromTitle} → ${tr.toTitle}`,
      `${tr.fromPath} → ${tr.toPath}`,
      String(tr.count),
      "",
      "",
      "",
    ]);
  }

  for (const click of report.topClicks) {
    rows.push([
      "Nejčastější kliknutí",
      click.targetLabel,
      click.targetTypeLabel,
      String(click.count),
      "",
      "",
      "",
    ]);
  }

  for (const doc of report.topDocuments) {
    rows.push([
      "Dokumenty",
      doc.title,
      doc.path,
      String(doc.total),
      String(doc.opens),
      String(doc.downloads),
      "celkem / otevření / stažení",
    ]);
  }

  for (const search of report.topSearches) {
    rows.push([
      "Vyhledávání",
      search.query,
      "",
      String(search.count),
      String(search.avgResults),
      "",
      "počet / průměr výsledků",
    ]);
  }

  for (const zero of report.zeroResultSearches) {
    rows.push([
      "Vyhledávání bez výsledku",
      zero.query,
      "",
      String(zero.count),
      "0",
      "",
      "dotazy bez nálezu",
    ]);
  }

  for (const div of report.toolsAndTeams.divisions) {
    rows.push([
      "Divize",
      div.name,
      div.code,
      String(div.activeUsers),
      String(div.views),
      String(div.sessions),
      `min. práh ${report.toolsAndTeams.privacyThreshold} uživatelé`,
    ]);
  }

  for (const loc of report.toolsAndTeams.locations) {
    rows.push([
      "Lokace",
      loc.name,
      loc.code,
      String(loc.activeUsers),
      String(loc.views),
      String(loc.sessions),
      `min. práh ${report.toolsAndTeams.privacyThreshold} uživatelé`,
    ]);
  }

  return toCsv(headers, rows);
}
