import { extractMediaIdFromUrl, extractMediaIdsFromBody, parseBlockNoteBody } from "@/lib/blocknote-content";
import { isUuid } from "@/lib/uuid";

export function parseCoverMediaId(value: unknown): { ok: true; mediaId: string | null } | { ok: false } {
  if (value === null || value === "") {
    return { ok: true, mediaId: null };
  }
  if (typeof value !== "string") {
    return { ok: false };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: true, mediaId: null };
  }
  if (isUuid(trimmed)) {
    return { ok: true, mediaId: trimmed.toLowerCase() };
  }
  const fromPath = extractMediaIdFromUrl(trimmed);
  if (fromPath) {
    return { ok: true, mediaId: fromPath };
  }
  return { ok: false };
}

export function resolveArticleCoverSrc(article: { coverPath: string | null; body: unknown }): string | null {
  if (article.coverPath) {
    const parsed = parseCoverMediaId(article.coverPath);
    if (parsed.ok && parsed.mediaId) {
      return `/api/v1/media/${parsed.mediaId}`;
    }
  }

  const blocks = parseBlockNoteBody(article.body);
  if (!blocks) {
    return null;
  }
  const mediaId = extractMediaIdsFromBody(blocks)[0];
  return mediaId ? `/api/v1/media/${mediaId}` : null;
}
