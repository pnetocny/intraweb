export const MAX_TAGS_PER_ITEM = 5;

export function normalizeTagSlug(input: string): string {
  const withoutDiacritics = input
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

  return withoutDiacritics
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function findExistingTagBySlug<T extends { slug: string }>(
  slug: string,
  existing: T[],
): T | undefined {
  return existing.find((tag) => tag.slug === slug);
}

export function resolveTagForSave(
  displayName: string,
  existing: Array<{ slug: string; name: string }>,
): { slug: string; name: string; created: boolean } {
  const slug = normalizeTagSlug(displayName);
  const duplicate = findExistingTagBySlug(slug, existing);
  if (duplicate) {
    return { slug: duplicate.slug, name: duplicate.name, created: false };
  }
  return { slug, name: displayName.trim(), created: true };
}

export function assertTagLimit(tagCount: number): { ok: true } | { ok: false; issue: "max_tags" } {
  if (tagCount > MAX_TAGS_PER_ITEM) {
    return { ok: false, issue: "max_tags" };
  }
  return { ok: true };
}
