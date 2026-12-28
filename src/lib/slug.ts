import { normalizeTagSlug } from "@/lib/tags";

export function slugifyTitle(input: string): string {
  const slug = normalizeTagSlug(input);
  return slug || "polozka";
}
