import { normalizeTagSlug } from "@/lib/tags";

export function parseTagSlugs(value: string | string[] | undefined): string[] {
  const raw = Array.isArray(value) ? value : value ? [value] : [];
  const slugs: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    for (const part of item.split(",")) {
      const slug = normalizeTagSlug(part);
      if (!slug || seen.has(slug)) {
        continue;
      }
      seen.add(slug);
      slugs.push(slug);
    }
  }
  return slugs.slice(0, 8);
}

export function tagFilterSearchParams(slugs: string[]): string {
  const params = new URLSearchParams();
  for (const slug of slugs) {
    params.append("tag", slug);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function articleTagListWhere(slugs: string[]) {
  if (slugs.length === 0) {
    return {};
  }
  return {
    AND: slugs.map((slug) => ({
      tags: { some: { tag: { slug } } },
    })),
  };
}

export function documentTagListWhere(slugs: string[]) {
  return articleTagListWhere(slugs);
}
