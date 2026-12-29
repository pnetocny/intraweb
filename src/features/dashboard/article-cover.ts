import { extractMediaIdFromUrl, extractMediaIdsFromBody, parseBlockNoteBody } from "@/lib/blocknote-content";
import { isUuid } from "@/lib/uuid";

export function resolveArticleCoverSrc(article: { coverPath: string | null; body: unknown }): string | null {
  if (article.coverPath) {
    const trimmed = article.coverPath.trim();
    if (isUuid(trimmed)) {
      return `/api/v1/media/${trimmed.toLowerCase()}`;
    }
    const fromPath = extractMediaIdFromUrl(trimmed);
    if (fromPath) {
      return `/api/v1/media/${fromPath}`;
    }
  }

  const blocks = parseBlockNoteBody(article.body);
  if (!blocks) {
    return null;
  }
  const mediaId = extractMediaIdsFromBody(blocks)[0];
  return mediaId ? `/api/v1/media/${mediaId}` : null;
}
