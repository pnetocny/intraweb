import { prisma } from "@/lib/db";
import { isModuleEnabled } from "@/lib/modules";
import { canAccessContent, type AccessGroup } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/current-user";
import { buildSearchNavItems } from "@/lib/navigation";
import type { ModuleKey } from "@/lib/module-keys";

export type SearchHit = {
  id: string;
  label: string;
  href: string;
  group: string;
};

function matchesQuery(label: string, query: string): boolean {
  if (!query) {
    return true;
  }
  return label.toLocaleLowerCase("cs").includes(query.toLocaleLowerCase("cs"));
}

export async function searchPortal(input: {
  user: CurrentUser;
  query: string;
  enabledModules: ModuleKey[];
}): Promise<SearchHit[]> {
  const query = input.query.trim();
  const navHits = buildSearchNavItems(input.user, input.enabledModules).filter((item) =>
    matchesQuery(item.label, query),
  );

  const hits: SearchHit[] = [...navHits];
  const newsEnabled = await isModuleEnabled("news");
  if (!newsEnabled) {
    return hits;
  }

  const articles = await prisma.article.findMany({
    where: {
      deletedAt: null,
      status: "PUBLISHED",
      ...(query
        ? {
            OR: [
              { title: { contains: query, mode: "insensitive" } },
              { perex: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ isMandatory: "desc" }, { publishedAt: "desc" }],
    take: query ? 12 : 6,
    select: {
      id: true,
      title: true,
      slug: true,
      isMandatory: true,
    },
  });

  const audiences = await prisma.contentAudience.findMany({
    where: {
      entityType: "ARTICLE",
      entityId: { in: articles.map((article) => article.id) },
    },
    include: { group: true },
  });

  for (const article of articles) {
    const targetGroups: AccessGroup[] = audiences
      .filter((row) => row.entityId === article.id)
      .map((row) => ({
        category: row.group.category,
        code: row.group.code,
        isActive: row.group.isActive,
      }));

    const allowed =
      canAccessContent({
        user: input.user,
        targetGroups,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }) === "ALLOW";

    if (!allowed) {
      continue;
    }

    hits.push({
      id: `article-${article.id}`,
      label: article.title,
      href: `/aktuality/${article.slug}`,
      group: article.isMandatory ? "Povinné čtení" : "Aktuality",
    });
  }

  return hits;
}
