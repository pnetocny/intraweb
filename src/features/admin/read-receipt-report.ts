import { prisma } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { formatPragueDateTime } from "@/lib/prague-time";

export async function loadMandatoryReadReport(articleId?: string) {
  const articles = await prisma.article.findMany({
    where: {
      deletedAt: null,
      isMandatory: true,
      status: "PUBLISHED",
      ...(articleId ? { id: articleId } : {}),
    },
    orderBy: { publishedAt: "desc" },
    select: { id: true, title: true, version: true, slug: true },
  });

  const users = await prisma.user.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      groups: { include: { group: { select: { category: true, code: true, name: true } } } },
    },
  });

  const receipts = await prisma.readReceipt.findMany({
    where: {
      articleId: { in: articles.map((article) => article.id) },
    },
  });

  return { articles, users, receipts };
}

export function buildReadReceiptCsv(input: {
  articles: Array<{ id: string; title: string; version: number }>;
  users: Array<{
    id: string;
    name: string;
    email: string;
    groups: Array<{ group: { category: string; code: string } }>;
  }>;
  receipts: Array<{ userId: string; articleId: string; articleVersion: number; readAt: Date }>;
}): string {
  const rows: string[][] = [];
  for (const article of input.articles) {
    for (const user of input.users) {
      const receipt = input.receipts.find(
        (item) =>
          item.userId === user.id && item.articleId === article.id && item.articleVersion === article.version,
      );
      rows.push([
        article.title,
        String(article.version),
        user.name,
        user.email,
        user.groups.map((membership) => `${membership.group.category}:${membership.group.code}`).join(" "),
        receipt ? "potvrzeno" : "nepotvrzeno",
        receipt ? formatPragueDateTime(receipt.readAt) : "",
      ]);
    }
  }
  return toCsv(
    ["Článek", "Verze", "Jméno", "E-mail", "Skupiny", "Stav", "Potvrzeno"],
    rows,
  );
}
