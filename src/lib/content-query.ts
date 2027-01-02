export const UNCATEGORIZED_CATEGORY_VALUE = "__none__";
export const UNCATEGORIZED_CATEGORY_LABEL = "Bez kategorie";

export function firstSearchParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0]?.trim() ?? "";
  }
  return value?.trim() ?? "";
}

export function buildSearchQuery(params: Record<string, string | string[] | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item) {
          search.append(key, item);
        }
      }
      continue;
    }
    if (value) {
      search.set(key, value);
    }
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return "0 B";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    const kilo = bytes / 1024;
    return `${kilo >= 10 ? Math.round(kilo) : kilo.toFixed(1).replace(".", ",")} kB`;
  }
  const mega = bytes / (1024 * 1024);
  return `${mega >= 10 ? Math.round(mega) : mega.toFixed(1).replace(".", ",")} MB`;
}

export type DocumentFileKind = "PDF" | "DOCX" | "XLSX" | "TXT" | "OTHER";

export function documentFileKind(mimeType: string, fileName: string): DocumentFileKind {
  const mime = mimeType.toLowerCase();
  const name = fileName.toLowerCase();
  if (mime === "application/pdf" || name.endsWith(".pdf")) {
    return "PDF";
  }
  if (mime.includes("wordprocessingml") || mime === "application/msword" || name.endsWith(".docx") || name.endsWith(".doc")) {
    return "DOCX";
  }
  if (mime.includes("spreadsheetml") || mime.includes("excel") || name.endsWith(".xlsx") || name.endsWith(".xls")) {
    return "XLSX";
  }
  if (mime.startsWith("text/") || name.endsWith(".txt")) {
    return "TXT";
  }
  return "OTHER";
}

export function canInlineDocument(mimeType: string, fileName: string): boolean {
  const kind = documentFileKind(mimeType, fileName);
  return kind === "PDF" || kind === "TXT";
}

export function documentDownloadHref(
  id: string,
  options?: { disposition?: "inline" | "attachment"; adminPreview?: boolean },
): string {
  const params = new URLSearchParams();
  params.set("disposition", options?.disposition ?? "inline");
  if (options?.adminPreview) {
    params.set("view", "adminPreview");
  }
  return `/api/v1/documents/${id}/download?${params.toString()}`;
}

export function contentDispositionHeader(input: {
  mimeType: string;
  fileName: string;
  requested: "inline" | "attachment";
}): string {
  const encoded = encodeURIComponent(input.fileName);
  const inline = input.requested === "inline" && canInlineDocument(input.mimeType, input.fileName);
  return `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encoded}`;
}
