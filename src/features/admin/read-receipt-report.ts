import { prisma } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { formatPragueDateTime } from "@/lib/prague-time";
import { loadAudienceMap } from "@/lib/audience";
import { canAccessContent, canManageAllMandatoryReads, canViewMandatoryReadArticle } from "@/lib/permissions";
import { summarizeAudienceSelection } from "@/lib/group-catalog";
import { formatDirectoryName } from "@/lib/people-directory";
import { isModuleEnabled } from "@/lib/modules";
import type { CurrentUser } from "@/lib/current-user";
import type { AccessGroup, AccessUser } from "@/lib/permissions";

export type MandatoryReadSummary = {
  id: string;
  title: string;
  slug: string;
  version: number;
  publishedAt: string | null;
  audienceSummary: string;
  confirmedCount: number;
  pendingCount: number;
  totalRecipients: number;
  percent: number;
};

export type MandatoryReadRecipient = {
  id: string;
  name: string;
  email: string;
  division: string;
  location: string;
  divisionCode: string;
  locationCode: string;
  confirmed: boolean;
  confirmedAt: string | null;
};

export type MandatoryReadDetail = MandatoryReadSummary & {
  recipients: MandatoryReadRecipient[];
  divisions: Array<{ code: string; name: string }>;
  locations: Array<{ code: string; name: string }>;
};

export type MandatoryReadAccessError = "FORBIDDEN" | "NOT_FOUND" | "MODULE_DISABLED";

type RecipientUser = {
  id: string;
  name: string;
  email: string;
  lastName: string | null;
  firstName: string | null;
  role: AccessUser["role"];
  isActive: boolean;
  groups: Array<{
    group: { category: AccessGroup["category"]; code: string; name: string; isActive: boolean };
  }>;
};

function percentOf(confirmed: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.round((confirmed / total) * 100);
}

function toAccessUser(user: RecipientUser): AccessUser {
  return {
    id: user.id,
    role: user.role,
    isActive: user.isActive,
    groups: user.groups
      .filter((membership) => membership.group.isActive)
      .map((membership) => ({
        category: membership.group.category,
        code: membership.group.code,
        isActive: membership.group.isActive,
      })),
  };
}

function groupName(user: RecipientUser, category: AccessGroup["category"]): { code: string; name: string } {
  const match = user.groups.find((membership) => membership.group.category === category && membership.group.isActive);
  return {
    code: match?.group.code ?? "",
    name: match?.group.name ?? "—",
  };
}

function isRecipient(user: RecipientUser, targetGroups: AccessGroup[]): boolean {
  return (
    canAccessContent({
      user: toAccessUser(user),
      targetGroups,
      moduleEnabled: true,
      status: "PUBLISHED",
      view: "reader",
      moduleKey: "news",
    }) === "ALLOW"
  );
}

async function loadActiveUsers(): Promise<RecipientUser[]> {
  return prisma.user.findMany({
    where: { isActive: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      lastName: true,
      firstName: true,
      role: true,
      isActive: true,
      groups: { include: { group: { select: { category: true, code: true, name: true, isActive: true } } } },
    },
  });
}

async function loadAudienceLabels(articleIds: string[]): Promise<Map<string, Array<{ category: string; name: string }>>> {
  const map = new Map<string, Array<{ category: string; name: string }>>();
  for (const id of articleIds) {
    map.set(id, []);
  }
  if (articleIds.length === 0) {
    return map;
  }
  const rows = await prisma.contentAudience.findMany({
    where: { entityType: "ARTICLE", entityId: { in: articleIds } },
    include: { group: { select: { category: true, name: true } } },
  });
  for (const row of rows) {
    const current = map.get(row.entityId) ?? [];
    current.push({ category: row.group.category, name: row.group.name });
    map.set(row.entityId, current);
  }
  return map;
}

function buildRecipients(input: {
  users: RecipientUser[];
  targetGroups: AccessGroup[];
  articleId: string;
  version: number;
  receipts: Array<{ userId: string; articleId: string; articleVersion: number; readAt: Date }>;
}): MandatoryReadRecipient[] {
  return input.users
    .filter((user) => isRecipient(user, input.targetGroups))
    .map((user) => {
      const receipt = input.receipts.find(
        (item) =>
          item.userId === user.id && item.articleId === input.articleId && item.articleVersion === input.version,
      );
      const division = groupName(user, "division");
      const location = groupName(user, "location");
      return {
        id: user.id,
        name: formatDirectoryName(user),
        email: user.email,
        division: division.name,
        location: location.name,
        divisionCode: division.code,
        locationCode: location.code,
        confirmed: Boolean(receipt),
        confirmedAt: receipt ? formatPragueDateTime(receipt.readAt) : null,
      };
    });
}

function uniqueOptions(rows: Array<{ code: string; name: string }>): Array<{ code: string; name: string }> {
  const seen = new Set<string>();
  const result: Array<{ code: string; name: string }> = [];
  for (const row of rows) {
    if (!row.code || seen.has(row.code)) {
      continue;
    }
    seen.add(row.code);
    result.push(row);
  }
  return result.sort((left, right) => left.name.localeCompare(right.name, "cs"));
}

export async function hasAuthoredPublishedMandatoryArticle(userId: string): Promise<boolean> {
  const count = await prisma.article.count({
    where: {
      authorId: userId,
      deletedAt: null,
      status: "PUBLISHED",
      isMandatory: true,
    },
  });
  return count > 0;
}

async function loadVisibleMandatoryArticles(user: CurrentUser) {
  const articles = await prisma.article.findMany({
    where: {
      deletedAt: null,
      isMandatory: true,
      status: "PUBLISHED",
    },
    orderBy: { publishedAt: "desc" },
    select: {
      id: true,
      title: true,
      slug: true,
      version: true,
      publishedAt: true,
      authorId: true,
    },
  });
  if (canManageAllMandatoryReads(user)) {
    return articles;
  }
  return articles.filter((article) => canViewMandatoryReadArticle(user, article));
}

export async function listMandatoryReadSummaries(
  user: CurrentUser,
): Promise<{ ok: true; data: MandatoryReadSummary[] } | { ok: false; code: MandatoryReadAccessError }> {
  if (!(await isModuleEnabled("news"))) {
    return { ok: false, code: "MODULE_DISABLED" };
  }
  const authored = user.role === "EDITOR" ? await hasAuthoredPublishedMandatoryArticle(user.id) : false;
  if (!canManageAllMandatoryReads(user) && !(user.role === "EDITOR" && authored)) {
    return { ok: false, code: "FORBIDDEN" };
  }

  const articles = await loadVisibleMandatoryArticles(user);
  const [users, audiences, labels, receipts] = await Promise.all([
    loadActiveUsers(),
    loadAudienceMap(
      "ARTICLE",
      articles.map((article) => article.id),
    ),
    loadAudienceLabels(articles.map((article) => article.id)),
    prisma.readReceipt.findMany({
      where: { articleId: { in: articles.map((article) => article.id) } },
      select: { userId: true, articleId: true, articleVersion: true, readAt: true },
    }),
  ]);

  const data = articles.map((article) => {
    const recipients = buildRecipients({
      users,
      targetGroups: audiences.get(article.id) ?? [],
      articleId: article.id,
      version: article.version,
      receipts,
    });
    const confirmedCount = recipients.filter((recipient) => recipient.confirmed).length;
    const totalRecipients = recipients.length;
    return {
      id: article.id,
      title: article.title,
      slug: article.slug,
      version: article.version,
      publishedAt: article.publishedAt ? article.publishedAt.toISOString() : null,
      audienceSummary: summarizeAudienceSelection(labels.get(article.id) ?? []),
      confirmedCount,
      pendingCount: totalRecipients - confirmedCount,
      totalRecipients,
      percent: percentOf(confirmedCount, totalRecipients),
    };
  });

  return { ok: true, data };
}

export async function loadMandatoryReadDetail(
  user: CurrentUser,
  articleId: string,
): Promise<{ ok: true; data: MandatoryReadDetail } | { ok: false; code: MandatoryReadAccessError }> {
  if (!(await isModuleEnabled("news"))) {
    return { ok: false, code: "MODULE_DISABLED" };
  }

  const article = await prisma.article.findFirst({
    where: { id: articleId, deletedAt: null, isMandatory: true, status: "PUBLISHED" },
    select: {
      id: true,
      title: true,
      slug: true,
      version: true,
      publishedAt: true,
      authorId: true,
    },
  });
  if (!article) {
    return { ok: false, code: "NOT_FOUND" };
  }
  if (!canViewMandatoryReadArticle(user, article)) {
    return { ok: false, code: "FORBIDDEN" };
  }

  const [users, audiences, labels, receipts] = await Promise.all([
    loadActiveUsers(),
    loadAudienceMap("ARTICLE", [article.id]),
    loadAudienceLabels([article.id]),
    prisma.readReceipt.findMany({
      where: { articleId: article.id },
      select: { userId: true, articleId: true, articleVersion: true, readAt: true },
    }),
  ]);

  const recipients = buildRecipients({
    users,
    targetGroups: audiences.get(article.id) ?? [],
    articleId: article.id,
    version: article.version,
    receipts,
  });
  const confirmedCount = recipients.filter((recipient) => recipient.confirmed).length;
  const totalRecipients = recipients.length;

  return {
    ok: true,
    data: {
      id: article.id,
      title: article.title,
      slug: article.slug,
      version: article.version,
      publishedAt: article.publishedAt ? article.publishedAt.toISOString() : null,
      audienceSummary: summarizeAudienceSelection(labels.get(article.id) ?? []),
      confirmedCount,
      pendingCount: totalRecipients - confirmedCount,
      totalRecipients,
      percent: percentOf(confirmedCount, totalRecipients),
      recipients,
      divisions: uniqueOptions(recipients.map((recipient) => ({ code: recipient.divisionCode, name: recipient.division }))),
      locations: uniqueOptions(recipients.map((recipient) => ({ code: recipient.locationCode, name: recipient.location }))),
    },
  };
}

export function buildMandatoryReadCsv(detail: MandatoryReadDetail): string {
  return toCsv(
    ["Článek", "Verze", "Jméno", "E-mail", "Divize", "Pobočka", "Stav", "Potvrzeno"],
    detail.recipients.map((recipient) => [
      detail.title,
      String(detail.version),
      recipient.name,
      recipient.email,
      recipient.division,
      recipient.location,
      recipient.confirmed ? "Potvrzeno" : "Nepotvrzeno",
      recipient.confirmedAt ?? "",
    ]),
  );
}

export async function loadMandatoryReadReport(articleId?: string) {
  const articles = await prisma.article.findMany({
    where: {
      deletedAt: null,
      isMandatory: true,
      status: "PUBLISHED",
      ...(articleId ? { id: articleId } : {}),
    },
    orderBy: { publishedAt: "desc" },
    select: { id: true, title: true, version: true, slug: true, authorId: true, publishedAt: true },
  });
  const users = await loadActiveUsers();
  const audiences = await loadAudienceMap(
    "ARTICLE",
    articles.map((article) => article.id),
  );
  const receipts = await prisma.readReceipt.findMany({
    where: { articleId: { in: articles.map((article) => article.id) } },
  });

  return {
    articles: articles.map((article) => {
      const recipients = buildRecipients({
        users,
        targetGroups: audiences.get(article.id) ?? [],
        articleId: article.id,
        version: article.version,
        receipts,
      });
      return { ...article, recipients };
    }),
    receipts,
  };
}

export function buildReadReceiptCsv(input: {
  articles: Array<{
    id: string;
    title: string;
    version: number;
    recipients?: MandatoryReadRecipient[];
  }>;
  users?: Array<{
    id: string;
    name: string;
    email: string;
    groups: Array<{ group: { category: string; code: string } }>;
  }>;
  receipts?: Array<{ userId: string; articleId: string; articleVersion: number; readAt: Date }>;
}): string {
  const rows: string[][] = [];
  for (const article of input.articles) {
    if (article.recipients) {
      for (const recipient of article.recipients) {
        rows.push([
          article.title,
          String(article.version),
          recipient.name,
          recipient.email,
          recipient.division,
          recipient.location,
          recipient.confirmed ? "Potvrzeno" : "Nepotvrzeno",
          recipient.confirmedAt ?? "",
        ]);
      }
      continue;
    }
    for (const user of input.users ?? []) {
      const receipt = (input.receipts ?? []).find(
        (item) =>
          item.userId === user.id && item.articleId === article.id && item.articleVersion === article.version,
      );
      const division =
        user.groups.find((membership) => membership.group.category === "division")?.group.code ?? "—";
      const location =
        user.groups.find((membership) => membership.group.category === "location")?.group.code ?? "—";
      rows.push([
        article.title,
        String(article.version),
        user.name,
        user.email,
        division,
        location,
        receipt ? "Potvrzeno" : "Nepotvrzeno",
        receipt ? formatPragueDateTime(receipt.readAt) : "",
      ]);
    }
  }
  return toCsv(["Článek", "Verze", "Jméno", "E-mail", "Divize", "Pobočka", "Stav", "Potvrzeno"], rows);
}
