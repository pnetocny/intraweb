import { isUuid } from "@/lib/uuid";

export type QuickLinkTargetType = "page" | "document" | "filter" | "custom";
export type QuickLinkFilterSection = "news" | "documents";
export type QuickLinkDocDisposition = "inline" | "attachment";

export function buildPageTargetUrl(slug: string, anchor?: string): string {
  const cleanSlug = slug.trim();
  if (!cleanSlug) {
    return "";
  }
  const cleanAnchor = anchor?.trim() ?? "";
  return cleanAnchor ? `/stranky/${cleanSlug}#${cleanAnchor}` : `/stranky/${cleanSlug}`;
}

export function buildDocumentTargetUrl(documentId: string, disposition: QuickLinkDocDisposition): string {
  const cleanId = documentId.trim();
  if (!cleanId) {
    return "";
  }
  return `/api/v1/documents/${cleanId}/download?disposition=${disposition}`;
}

export function buildFilteredViewUrl(input: {
  section: QuickLinkFilterSection;
  categorySlug?: string;
  tagSlug?: string;
  mandatoryOnly?: boolean;
}): string {
  const base = input.section === "news" ? "/aktuality" : "/dokumenty";
  const params = new URLSearchParams();
  const category = input.categorySlug?.trim() ?? "";
  const tag = input.tagSlug?.trim() ?? "";
  if (category) {
    params.set("kategorie", category);
  }
  if (tag) {
    params.set("tag", tag);
  }
  if (input.section === "news" && input.mandatoryOnly) {
    params.set("povinne", "1");
  }
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

export type DetectedQuickLinkTarget =
  | { type: "page"; slug: string; anchor: string }
  | { type: "document"; documentId: string; disposition: QuickLinkDocDisposition }
  | {
      type: "filter";
      section: QuickLinkFilterSection;
      categorySlug: string;
      tagSlug: string;
      mandatoryOnly: boolean;
    }
  | { type: "custom" };

export function detectQuickLinkTarget(url: string): DetectedQuickLinkTarget {
  const trimmed = url.trim();
  if (!trimmed.startsWith("/")) {
    return { type: "custom" };
  }

  const pageMatch = /^\/stranky\/([^/?#]+)(?:#([^?#]+))?$/.exec(trimmed);
  if (pageMatch?.[1]) {
    return {
      type: "page",
      slug: pageMatch[1],
      anchor: pageMatch[2] ?? "",
    };
  }

  const docMatch = /^\/api\/v1\/documents\/([^/?#]+)\/download(?:\?([^#]*))?$/.exec(trimmed);
  if (docMatch?.[1] && isUuid(docMatch[1])) {
    const params = new URLSearchParams(docMatch[2] ?? "");
    const disposition: QuickLinkDocDisposition =
      params.get("disposition") === "attachment" ? "attachment" : "inline";
    return {
      type: "document",
      documentId: docMatch[1],
      disposition,
    };
  }

  const filterMatch = /^\/(aktuality|dokumenty)(?:\?([^#]*))?$/.exec(trimmed);
  if (filterMatch?.[1]) {
    const section: QuickLinkFilterSection = filterMatch[1] === "aktuality" ? "news" : "documents";
    const params = new URLSearchParams(filterMatch[2] ?? "");
    const categorySlug = params.get("kategorie") ?? "";
    const tagSlug = params.get("tag") ?? "";
    const mandatoryOnly = section === "news" && params.get("povinne") === "1";
    return {
      type: "filter",
      section,
      categorySlug,
      tagSlug,
      mandatoryOnly,
    };
  }

  return { type: "custom" };
}
