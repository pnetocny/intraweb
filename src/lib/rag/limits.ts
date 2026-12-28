export const RAG_CHUNK_TARGET_CHARS = 1000;
export const RAG_CHUNK_OVERLAP_CHARS = 150;
export const RAG_MAX_EXTRACTED_CHARS = 400_000;
export const RAG_MAX_CHUNKS_PER_ITEM = 200;
export const RAG_MAX_QUERY_CHARS = 2000;
export const RAG_CHAT_RATE_LIMIT = 20;
export const RAG_CHAT_RATE_WINDOW_SEC = 60;

export function getRagMaxFileBytes(): number {
  const raw = Number(process.env.MAX_UPLOAD_MB ?? "25");
  const megabytes = Number.isFinite(raw) && raw > 0 ? raw : 25;
  return Math.floor(megabytes * 1024 * 1024);
}

export function getMaxContextChunks(): number {
  const raw = Number(process.env.GEMINI_MAX_CONTEXT_CHUNKS ?? 8);
  if (!Number.isFinite(raw) || raw < 1) {
    return 8;
  }
  return Math.min(Math.floor(raw), 16);
}

export function clipExtractedText(text: string): string {
  const normalized = text.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim();
  if (normalized.length <= RAG_MAX_EXTRACTED_CHARS) {
    return normalized;
  }
  return normalized.slice(0, RAG_MAX_EXTRACTED_CHARS);
}
