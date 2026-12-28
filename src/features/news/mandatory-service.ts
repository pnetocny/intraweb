import { prisma } from "@/lib/db";
import { loadAudienceMap } from "@/lib/audience";
import { filterReaderContent } from "@/lib/content-access";
import { isModuleEnabled } from "@/lib/modules";
import { shouldRequireMandatoryRead } from "@/lib/read-receipts";
import type { CurrentUser } from "@/lib/current-user";

export async function listPendingMandatoryArticles(user: CurrentUser) {
  const moduleEnabled = await isModuleEnabled("news");
  if (!moduleEnabled) {
    return [];
  }

  const articles = await prisma.article.findMany({
    where: { deletedAt: null, status: "PUBLISHED", isMandatory: true },
    orderBy: { publishedAt: "asc" },
    include: {
      receipts: {
        where: { userId: user.id },
        select: { articleVersion: true },
      },
    },
  });

  const audiences = await loadAudienceMap(
    "ARTICLE",
    articles.map((article) => article.id),
  );
  const visible = filterReaderContent({
    user,
    items: articles,
    audiences,
    moduleEnabled: true,
    moduleKey: "news",
  });

  return visible.filter((article) =>
    shouldRequireMandatoryRead({
      isMandatory: article.isMandatory,
      status: article.status,
      articleVersion: article.version,
      receipts: article.receipts,
    }),
  );
}
