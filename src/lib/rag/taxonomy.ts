export type RagTaxonomy = {
  categorySlug: string | null;
  categoryName: string | null;
  tags: Array<{ slug: string; name: string }>;
};

export function taxonomySearchText(taxonomy: RagTaxonomy): string {
  const parts: string[] = [];
  if (taxonomy.categoryName) {
    parts.push(`Kategorie: ${taxonomy.categoryName}`);
  }
  if (taxonomy.categorySlug) {
    parts.push(`kategorie-${taxonomy.categorySlug}`);
  }
  if (taxonomy.tags.length > 0) {
    parts.push(`Štítky: ${taxonomy.tags.map((tag) => tag.name).join(", ")}`);
    parts.push(taxonomy.tags.map((tag) => tag.slug).join(" "));
  }
  return parts.join("\n");
}

export function appendTaxonomyToContent(content: string, taxonomy: RagTaxonomy): string {
  const extra = taxonomySearchText(taxonomy);
  if (!extra) {
    return content;
  }
  return `${content.trim()}\n${extra}`;
}

export function taxonomyMetadata(taxonomy: RagTaxonomy) {
  return {
    categorySlug: taxonomy.categorySlug,
    categoryName: taxonomy.categoryName,
    tags: taxonomy.tags,
    tagSlugs: taxonomy.tags.map((tag) => tag.slug),
    tagNames: taxonomy.tags.map((tag) => tag.name),
  };
}
