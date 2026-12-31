import { prisma } from "@/lib/db";

export function articleReadKey(articleId: string, articleVersion: number): string {
  return `${articleId}:${articleVersion}`;
}

export async function markArticleAsRead(
  userId: string,
  articleId: string,
  articleVersion: number,
): Promise<void> {
  await prisma.articleRead.upsert({
    where: {
      userId_articleId_articleVersion: {
        userId,
        articleId,
        articleVersion,
      },
    },
    update: { readAt: new Date() },
    create: {
      userId,
      articleId,
      articleVersion,
    },
  });
}

export async function unmarkArticleAsRead(
  userId: string,
  articleId: string,
  articleVersion: number,
): Promise<void> {
  await prisma.articleRead.deleteMany({
    where: {
      userId,
      articleId,
      articleVersion,
    },
  });
}

export async function isArticleMarkedRead(
  userId: string,
  articleId: string,
  articleVersion: number,
): Promise<boolean> {
  const existing = await prisma.articleRead.findUnique({
    where: {
      userId_articleId_articleVersion: {
        userId,
        articleId,
        articleVersion,
      },
    },
    select: { id: true },
  });
  return Boolean(existing);
}

export async function listReadArticleKeys(
  userId: string,
  articles: ReadonlyArray<{ id: string; version: number }>,
): Promise<Set<string>> {
  const ids = [...new Set(articles.map((article) => article.id))];
  if (ids.length === 0) {
    return new Set();
  }
  const rows = await prisma.articleRead.findMany({
    where: {
      userId,
      articleId: { in: ids },
    },
    select: {
      articleId: true,
      articleVersion: true,
    },
  });
  return new Set(rows.map((row) => articleReadKey(row.articleId, row.articleVersion)));
}

export function filterLatestArticlesForHome<
  T extends { id: string; version: number; isMandatory: boolean },
>(input: {
  articles: readonly T[];
  hideReadNewsOnHome: boolean;
  readKeys: ReadonlySet<string>;
  limit: number;
}): {
  items: T[];
  allHiddenAsRead: boolean;
} {
  const safeLimit = Math.max(1, Math.floor(input.limit));
  if (!input.hideReadNewsOnHome) {
    return {
      items: input.articles.slice(0, safeLimit),
      allHiddenAsRead: false,
    };
  }
  const visible = input.articles.filter((article) => {
    // Povinné zprávy se nikdy neskrývají přes ArticleRead — řídí je výhradně ReadReceipt.
    if (article.isMandatory) {
      return true;
    }
    return !input.readKeys.has(articleReadKey(article.id, article.version));
  });
  return {
    items: visible.slice(0, safeLimit),
    allHiddenAsRead: input.articles.length > 0 && visible.length === 0,
  };
}
