import { inlinePlainText, parseBlockNoteBody, type BlockNoteBlock } from "@/lib/blocknote-content";
import { slugifyTitle } from "@/lib/slug";

export type PageOutlineItem = {
  id: string;
  text: string;
  level: 2 | 3;
};

export function nextHeadingAnchorId(text: string, used: Map<string, number>): string {
  const base = slugifyTitle(text) || "nadpis";
  const count = used.get(base) ?? 0;
  used.set(base, count + 1);
  return count === 0 ? base : `${base}-${count + 1}`;
}

export function extractPageOutline(body: unknown): PageOutlineItem[] {
  const blocks = parseBlockNoteBody(body);
  if (!blocks) {
    return [];
  }
  const used = new Map<string, number>();
  const items: PageOutlineItem[] = [];

  const walk = (nodes: BlockNoteBlock[]) => {
    for (const block of nodes) {
      if (block.type === "heading") {
        const levelRaw = typeof block.props?.level === "number" ? block.props.level : 2;
        if (levelRaw === 2 || levelRaw === 3) {
          const text = inlinePlainText(block.content).trim();
          if (text) {
            items.push({
              id: nextHeadingAnchorId(text, used),
              text,
              level: levelRaw,
            });
          }
        }
      }
      const rendersChildren =
        block.type === "bulletListItem" ||
        block.type === "numberedListItem" ||
        block.type === "quote" ||
        block.type === "callout" ||
        block.type === "paragraph" ||
        !block.type;
      if (rendersChildren && block.children && block.children.length > 0) {
        walk(block.children);
      }
    }
  };

  walk(blocks);
  return items;
}

export function pageExcerpt(body: unknown, fallback: string): string {
  const blocks = parseBlockNoteBody(body);
  if (!blocks) {
    return fallback;
  }
  for (const block of blocks) {
    if (block.type === "paragraph") {
      const text = inlinePlainText(block.content).trim();
      if (text) {
        return text.length > 160 ? `${text.slice(0, 157).trim()}…` : text;
      }
    }
  }
  return fallback;
}

export type PageThemeId = "benefity" | "brand" | "pobocky" | "archiv" | "dalsi";

export const PAGE_THEME_ORDER: PageThemeId[] = ["benefity", "brand", "pobocky", "archiv", "dalsi"];

export const PAGE_THEME_LABELS: Record<PageThemeId, string> = {
  benefity: "Benefity",
  brand: "Brand a šablony",
  pobocky: "Pobočky",
  archiv: "Archiv akcí",
  dalsi: "Další stránky",
};

export function pageThemeId(slug: string): PageThemeId {
  if (slug.includes("benefit")) {
    return "benefity";
  }
  if (slug.includes("brand") || slug.includes("logo")) {
    return "brand";
  }
  if (slug.includes("pobocka")) {
    return "pobocky";
  }
  if (slug.includes("archiv") || slug.includes("akci")) {
    return "archiv";
  }
  return "dalsi";
}
