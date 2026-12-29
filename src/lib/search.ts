import { prisma } from "@/lib/db";
import { isModuleEnabled } from "@/lib/modules";
import { canAccessContent } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/current-user";
import { buildSearchNavItems } from "@/lib/navigation";
import type { ModuleKey } from "@/lib/module-keys";
import { loadAudienceMap } from "@/lib/audience";
import { filterReaderContent } from "@/lib/content-access";
import { tagFilterSearchParams } from "@/lib/tag-query";
import { hasAuthoredPublishedMandatoryArticle } from "@/features/admin/read-receipt-report";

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
  const authoredMandatoryRead =
    input.user.role === "EDITOR" ? await hasAuthoredPublishedMandatoryArticle(input.user.id) : false;
  const navHits = buildSearchNavItems(input.user, input.enabledModules, [], { authoredMandatoryRead }).filter((item) =>
    matchesQuery(item.label, query),
  );

  const hits: SearchHit[] = [...navHits];

  if (await isModuleEnabled("news")) {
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
        status: true,
      },
    });
    const audiences = await loadAudienceMap(
      "ARTICLE",
      articles.map((article) => article.id),
    );
    const visible = filterReaderContent({
      user: input.user,
      items: articles,
      audiences,
      moduleEnabled: true,
      moduleKey: "news",
    });
    for (const article of visible) {
      hits.push({
        id: `article-${article.id}`,
        label: article.title,
        href: `/aktuality/${article.slug}`,
        group: article.isMandatory ? "Povinné čtení" : "Aktuality",
      });
    }
  }

  if (await isModuleEnabled("documents")) {
    const documents = await prisma.document.findMany({
      where: {
        deletedAt: null,
        status: "PUBLISHED",
        ...(query
          ? {
              OR: [
                { title: { contains: query, mode: "insensitive" } },
                { description: { contains: query, mode: "insensitive" } },
                { fileName: { contains: query, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: query ? 12 : 6,
      select: { id: true, title: true, status: true },
    });
    const audiences = await loadAudienceMap(
      "DOCUMENT",
      documents.map((document) => document.id),
    );
    const visible = filterReaderContent({
      user: input.user,
      items: documents,
      audiences,
      moduleEnabled: true,
      moduleKey: "documents",
    });
    for (const document of visible) {
      hits.push({
        id: `document-${document.id}`,
        label: document.title,
        href: `/dokumenty#${document.id}`,
        group: "Dokumenty",
      });
    }

    const forms = await prisma.formDefinition.findMany({
      where: {
        deletedAt: null,
        status: "PUBLISHED",
        ...(query ? { title: { contains: query, mode: "insensitive" } } : {}),
      },
      take: query ? 8 : 4,
      select: { id: true, title: true, slug: true, status: true },
    });
    const formAudiences = await loadAudienceMap(
      "FORM",
      forms.map((form) => form.id),
    );
    const visibleForms = filterReaderContent({
      user: input.user,
      items: forms,
      audiences: formAudiences,
      moduleEnabled: true,
      moduleKey: "documents",
    });
    for (const form of visibleForms) {
      hits.push({
        id: `form-${form.id}`,
        label: form.title,
        href: `/formulare/${form.slug}`,
        group: "Formuláře",
      });
    }
  }

  const pages = await prisma.page.findMany({
    where: {
      deletedAt: null,
      status: "PUBLISHED",
      ...(query ? { title: { contains: query, mode: "insensitive" } } : {}),
    },
    take: query ? 8 : 4,
    select: { id: true, title: true, slug: true, status: true },
  });
  const pageAudiences = await loadAudienceMap(
    "PAGE",
    pages.map((page) => page.id),
  );
  for (const page of pages) {
    const allowed =
      canAccessContent({
        user: input.user,
        targetGroups: pageAudiences.get(page.id) ?? [],
        moduleEnabled: true,
        status: page.status,
        view: "reader",
        moduleKey: "dashboard",
      }) === "ALLOW";
    if (!allowed) {
      continue;
    }
    hits.push({
      id: `page-${page.id}`,
      label: page.title,
      href: `/stranky/${page.slug}`,
      group: "Stránky",
    });
  }

  if (await isModuleEnabled("merch")) {
    const products = await prisma.merchProduct.findMany({
      where: {
        status: "ACTIVE",
        deletedAt: null,
        ...(query
          ? {
              OR: [
                { name: { contains: query, mode: "insensitive" } },
                { description: { contains: query, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      take: query ? 8 : 4,
      select: { id: true, name: true, slug: true },
    });
    const merchAudiences = await loadAudienceMap(
      "MERCH_PRODUCT",
      products.map((product) => product.id),
    );
    const visibleProducts = filterReaderContent({
      user: input.user,
      items: products.map((product) => ({ ...product, status: "PUBLISHED" as const })),
      audiences: merchAudiences,
      moduleEnabled: true,
      moduleKey: "merch",
    });
    for (const product of visibleProducts) {
      hits.push({
        id: `merch-${product.id}`,
        label: product.name,
        href: `/merch/${product.slug}`,
        group: "Merch",
      });
    }
  }

  if (query) {
    const tags = await prisma.tag.findMany({
      where: {
        OR: [
          { name: { contains: query, mode: "insensitive" } },
          { slug: { contains: query, mode: "insensitive" } },
        ],
      },
      orderBy: { name: "asc" },
      take: 8,
      select: { id: true, name: true, slug: true },
    });
    const newsEnabled = await isModuleEnabled("news");
    const documentsEnabled = await isModuleEnabled("documents");
    for (const tag of tags) {
      if (newsEnabled) {
        hits.push({
          id: `tag-news-${tag.id}`,
          label: `${tag.name} · aktuality`,
          href: `/aktuality${tagFilterSearchParams([tag.slug])}`,
          group: "Štítky",
        });
      }
      if (documentsEnabled) {
        hits.push({
          id: `tag-docs-${tag.id}`,
          label: `${tag.name} · dokumenty`,
          href: `/dokumenty${tagFilterSearchParams([tag.slug])}`,
          group: "Štítky",
        });
      }
    }
  }

  if (await isModuleEnabled("people")) {
    const people = await prisma.user.findMany({
      where: {
        isActive: true,
        ...(query
          ? {
              OR: [
                { name: { contains: query, mode: "insensitive" } },
                { lastName: { contains: query, mode: "insensitive" } },
                { firstName: { contains: query, mode: "insensitive" } },
                { email: { contains: query, mode: "insensitive" } },
                { team: { contains: query, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { name: "asc" },
      take: query ? 8 : 4,
      select: { id: true, name: true, lastName: true, firstName: true, email: true },
    });
    for (const person of people) {
      hits.push({
        id: `person-${person.id}`,
        label: person.lastName && person.firstName ? `${person.lastName} ${person.firstName}` : person.name,
        href: `/lide?q=${encodeURIComponent(person.email)}`,
        group: "Lidé",
      });
    }
  }

  return hits;
}
