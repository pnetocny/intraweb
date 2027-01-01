export const RAG_CHUNK_TARGET_CHARS = 1000;
export const RAG_CHUNK_OVERLAP_CHARS = 150;
export const RAG_MAX_EXTRACTED_CHARS = 400_000;
export const RAG_MAX_CHUNKS_PER_ITEM = 200;
export const RAG_MAX_QUERY_CHARS = 2000;
export const RAG_MAX_HISTORY_MESSAGES = 8;
export const RAG_MAX_HISTORY_MESSAGE_CHARS = 1200;
export const RAG_MAX_HISTORY_TOTAL_CHARS = 5000;
export const RAG_CHAT_RATE_LIMIT = 20;
export const RAG_CHAT_RATE_WINDOW_SEC = 60;

export const DEFAULT_RAG_MIN_SIMILARITY_LIVE = 0.56;
export const DEFAULT_RAG_MIN_SIMILARITY_MOCK = 0.35;
export const DEFAULT_RAG_EXTRACT_TIMEOUT_MS = 15_000;
export const DEFAULT_RAG_PDF_MAX_PAGES = 100;
export const DEFAULT_RAG_XLSX_MAX_ROWS = 5_000;
export const DEFAULT_RAG_XLSX_MAX_CELLS = 50_000;
export const DEFAULT_RAG_ZIP_MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
export const DEFAULT_RAG_ZIP_MAX_RATIO = 100;
export const DEFAULT_RAG_ZIP_MAX_ENTRIES = 1_000;

function readBoundedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(Math.max(Math.floor(parsed), min), max);
}

function readBoundedFloat(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(Math.max(parsed, min), max);
}

export function getRagMaxFileBytes(): number {
  const raw = Number(process.env.MAX_UPLOAD_MB ?? "25");
  const megabytes = Number.isFinite(raw) && raw > 0 ? raw : 25;
  return Math.floor(megabytes * 1024 * 1024);
}

export function getMaxContextChunks(): number {
  return readBoundedInt(process.env.GEMINI_MAX_CONTEXT_CHUNKS, 8, 1, 16);
}

export function getRagMinSimilarity(mode: "mock" | "live"): number {
  const modeSpecific = mode === "live" ? process.env.RAG_MIN_SIMILARITY_LIVE : process.env.RAG_MIN_SIMILARITY_MOCK;
  const fallback = mode === "live" ? DEFAULT_RAG_MIN_SIMILARITY_LIVE : DEFAULT_RAG_MIN_SIMILARITY_MOCK;
  return readBoundedFloat(modeSpecific ?? process.env.RAG_MIN_SIMILARITY, fallback, 0, 1);
}

export function getRagExtractTimeoutMs(): number {
  return readBoundedInt(process.env.RAG_EXTRACT_TIMEOUT_MS, DEFAULT_RAG_EXTRACT_TIMEOUT_MS, 500, 60_000);
}

export function getRagPdfMaxPages(): number {
  return readBoundedInt(process.env.RAG_PDF_MAX_PAGES, DEFAULT_RAG_PDF_MAX_PAGES, 1, 1_000);
}

export function getRagXlsxMaxRows(): number {
  return readBoundedInt(process.env.RAG_XLSX_MAX_ROWS, DEFAULT_RAG_XLSX_MAX_ROWS, 1, 50_000);
}

export function getRagXlsxMaxCells(): number {
  return readBoundedInt(process.env.RAG_XLSX_MAX_CELLS, DEFAULT_RAG_XLSX_MAX_CELLS, 10, 500_000);
}

export function getRagZipMaxUncompressedBytes(): number {
  return readBoundedInt(
    process.env.RAG_ZIP_MAX_UNCOMPRESSED_BYTES,
    DEFAULT_RAG_ZIP_MAX_UNCOMPRESSED_BYTES,
    1024,
    200 * 1024 * 1024,
  );
}

export function getRagZipMaxRatio(): number {
  return readBoundedInt(process.env.RAG_ZIP_MAX_RATIO, DEFAULT_RAG_ZIP_MAX_RATIO, 2, 1_000);
}

export function getRagZipMaxEntries(): number {
  return readBoundedInt(process.env.RAG_ZIP_MAX_ENTRIES, DEFAULT_RAG_ZIP_MAX_ENTRIES, 5, 10_000);
}

export function clipExtractedText(text: string): string {
  const normalized = text.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim();
  if (normalized.length <= RAG_MAX_EXTRACTED_CHARS) {
    return normalized;
  }
  return normalized.slice(0, RAG_MAX_EXTRACTED_CHARS);
}
