import { isSafeContentUrl, isSafeLinkUrl } from "@/lib/safe-url";
import {
  isCalloutBorderColor,
  isCalloutVariant,
  isImageAlignment,
  isImageSize,
  isProseBgColor,
  isProseTextColor,
} from "@/lib/prose-tokens";
import { isUuid } from "@/lib/uuid";

export type BlockNoteInline =
  | { type: "text"; text: string; styles?: Record<string, unknown> }
  | { type: "link"; href: string; openInNewTab?: boolean; content: BlockNoteInline[] }
  | { type: string; [key: string]: unknown };

export type BlockNoteTableCell =
  | BlockNoteInline[]
  | {
      type?: "tableCell";
      props?: Record<string, unknown>;
      content?: BlockNoteInline[];
    };

export type BlockNoteTableRow = {
  cells: BlockNoteTableCell[];
};

export type BlockNoteTableContent = {
  type: "tableContent";
  columnWidths?: Array<number | undefined>;
  headerRows?: number;
  headerCols?: number;
  rows: BlockNoteTableRow[];
};

export type BlockNoteBlock = {
  id?: string;
  type: string;
  props?: Record<string, unknown>;
  content?: BlockNoteInline[] | BlockNoteTableContent | string;
  children?: BlockNoteBlock[];
};

export const EMPTY_BLOCKNOTE_BODY: BlockNoteBlock[] = [
  {
    type: "paragraph",
    content: [],
  },
];

const ALLOWED_BLOCK_TYPES = new Set<string>([
  "paragraph",
  "heading",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "quote",
  "callout",
  "divider",
  "table",
  "codeBlock",
  "image",
  "video",
  "file",
  "audio",
  "toggleListItem",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isTableContent(value: unknown): value is BlockNoteTableContent {
  return isRecord(value) && value.type === "tableContent" && Array.isArray(value.rows);
}

export function extractTableCellInline(cell: BlockNoteTableCell): BlockNoteInline[] {
  if (Array.isArray(cell)) {
    return cell;
  }
  if (isRecord(cell) && Array.isArray(cell.content)) {
    return cell.content as BlockNoteInline[];
  }
  return [];
}

export function parseBlockNoteBody(value: unknown): BlockNoteBlock[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const blocks: BlockNoteBlock[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.type !== "string") {
      return null;
    }
    blocks.push(item as BlockNoteBlock);
  }
  return blocks;
}

function collectInlineUrls(content: BlockNoteInline[], issues: string[]): void {
  for (const item of content) {
    if (!isRecord(item)) {
      continue;
    }
    if (item.type === "link" && typeof item.href === "string" && item.href.trim() && !isSafeLinkUrl(item.href)) {
      issues.push(item.href);
    }
    if ("content" in item && Array.isArray(item.content)) {
      collectInlineUrls(item.content as BlockNoteInline[], issues);
    }
  }
}

function collectUnsafeUrls(blocks: BlockNoteBlock[], issues: string[]): void {
  for (const block of blocks) {
    const props = isRecord(block.props) ? block.props : {};
    for (const key of ["url", "src"] as const) {
      const raw = props[key];
      if (typeof raw === "string" && raw.trim() && !isSafeContentUrl(raw)) {
        issues.push(raw);
      }
    }
    if (typeof props.href === "string" && props.href.trim() && !isSafeLinkUrl(props.href)) {
      issues.push(props.href);
    }
    if (Array.isArray(block.content)) {
      collectInlineUrls(block.content, issues);
    } else if (isTableContent(block.content)) {
      for (const row of block.content.rows) {
        if (!row || !Array.isArray(row.cells)) {
          continue;
        }
        for (const cell of row.cells) {
          collectInlineUrls(extractTableCellInline(cell), issues);
        }
      }
    }
    if (Array.isArray(block.children)) {
      collectUnsafeUrls(block.children, issues);
    }
  }
}

export function validateBlockNoteUrls(body: BlockNoteBlock[]): { ok: true } | { ok: false; urls: string[] } {
  const urls: string[] = [];
  collectUnsafeUrls(body, urls);
  if (urls.length > 0) {
    return { ok: false, urls };
  }
  return { ok: true };
}

export type BlockValidationIssue = {
  issue: "unsafe_url" | "invalid_color" | "invalid_block";
  detail: string;
};

function collectInlineValidationIssues(content: BlockNoteInline[], issues: BlockValidationIssue[]): void {
  for (const item of content) {
    if (!isRecord(item)) {
      continue;
    }
    if (item.type === "link" && typeof item.href === "string" && item.href.trim() && !isSafeLinkUrl(item.href)) {
      issues.push({ issue: "unsafe_url", detail: item.href });
    }
    if (item.type === "text" && isRecord(item.styles)) {
      const textColor = item.styles.textColor;
      if (textColor !== undefined && !isProseTextColor(textColor)) {
        issues.push({ issue: "invalid_color", detail: `textColor:${String(textColor)}` });
      }
      const backgroundColor = item.styles.backgroundColor;
      if (backgroundColor !== undefined && !isProseBgColor(backgroundColor)) {
        issues.push({ issue: "invalid_color", detail: `backgroundColor:${String(backgroundColor)}` });
      }
      const linkTarget = item.styles.linkTarget;
      if (linkTarget !== undefined && linkTarget !== "blank" && linkTarget !== "same") {
        issues.push({ issue: "invalid_block", detail: `linkTarget:${String(linkTarget)}` });
      }
    }
    if ("content" in item && Array.isArray(item.content)) {
      collectInlineValidationIssues(item.content as BlockNoteInline[], issues);
    }
  }
}

function collectBlockValidationIssues(blocks: BlockNoteBlock[], issues: BlockValidationIssue[]): void {
  for (const block of blocks) {
    if (!ALLOWED_BLOCK_TYPES.has(block.type)) {
      issues.push({ issue: "invalid_block", detail: `type:${block.type}` });
      continue;
    }
    const props = isRecord(block.props) ? block.props : {};

    for (const key of ["url", "src"] as const) {
      const raw = props[key];
      if (typeof raw === "string" && raw.trim() && !isSafeContentUrl(raw)) {
        issues.push({ issue: "unsafe_url", detail: raw });
      }
    }
    if (typeof props.href === "string" && props.href.trim() && !isSafeLinkUrl(props.href)) {
      issues.push({ issue: "unsafe_url", detail: props.href });
    }

    if (props.textColor !== undefined && !isProseTextColor(props.textColor)) {
      issues.push({ issue: "invalid_color", detail: `block.textColor:${String(props.textColor)}` });
    }
    if (props.backgroundColor !== undefined && !isProseBgColor(props.backgroundColor)) {
      issues.push({ issue: "invalid_color", detail: `block.backgroundColor:${String(props.backgroundColor)}` });
    }

    if (block.type === "heading" && props.level !== undefined) {
      if (typeof props.level !== "number" || !Number.isInteger(props.level) || props.level < 1 || props.level > 4) {
        issues.push({ issue: "invalid_block", detail: `heading.level:${String(props.level)}` });
      }
    }

    if (block.type === "callout") {
      if (props.variant !== undefined && !isCalloutVariant(props.variant)) {
        issues.push({ issue: "invalid_block", detail: `callout.variant:${String(props.variant)}` });
      }
      if (props.borderColor !== undefined && !isCalloutBorderColor(props.borderColor)) {
        issues.push({ issue: "invalid_color", detail: `callout.borderColor:${String(props.borderColor)}` });
      }
    }

    if (block.type === "image") {
      if (props.alignment !== undefined && !isImageAlignment(props.alignment)) {
        issues.push({ issue: "invalid_block", detail: `image.alignment:${String(props.alignment)}` });
      }
      if (props.size !== undefined && !isImageSize(props.size)) {
        issues.push({ issue: "invalid_block", detail: `image.size:${String(props.size)}` });
      }
    }

    if (Array.isArray(block.content)) {
      collectInlineValidationIssues(block.content, issues);
    } else if (isTableContent(block.content)) {
      for (const row of block.content.rows) {
        if (!row || !Array.isArray(row.cells)) {
          continue;
        }
        for (const cell of row.cells) {
          if (isRecord(cell) && isRecord(cell.props)) {
            if (cell.props.textColor !== undefined && !isProseTextColor(cell.props.textColor)) {
              issues.push({ issue: "invalid_color", detail: `cell.textColor:${String(cell.props.textColor)}` });
            }
            if (cell.props.backgroundColor !== undefined && !isProseBgColor(cell.props.backgroundColor)) {
              issues.push({ issue: "invalid_color", detail: `cell.backgroundColor:${String(cell.props.backgroundColor)}` });
            }
          }
          collectInlineValidationIssues(extractTableCellInline(cell), issues);
        }
      }
    }

    if (Array.isArray(block.children)) {
      collectBlockValidationIssues(block.children, issues);
    }
  }
}

export function validateBlockNoteContent(
  body: BlockNoteBlock[],
): { ok: true } | { ok: false; issue: "unsafe_url" | "invalid_color" | "invalid_block"; issues: BlockValidationIssue[] } {
  const issues: BlockValidationIssue[] = [];
  collectBlockValidationIssues(body, issues);
  if (issues.length === 0) {
    return { ok: true };
  }
  const primary =
    issues.find((item) => item.issue === "unsafe_url")?.issue ??
    issues.find((item) => item.issue === "invalid_color")?.issue ??
    "invalid_block";
  return { ok: false, issue: primary, issues };
}

const MEDIA_URL_REGEX = /^\/api\/v1\/media\/([0-9a-f-]{36})(?:[/?#].*)?$/i;

export function extractMediaIdFromUrl(url: string): string | null {
  const match = MEDIA_URL_REGEX.exec(url.trim());
  const id = match?.[1];
  return id && isUuid(id) ? id.toLowerCase() : null;
}

export function extractMediaIdsFromBody(blocks: BlockNoteBlock[]): string[] {
  const ids = new Set<string>();
  const walk = (items: BlockNoteBlock[]) => {
    for (const block of items) {
      const props = isRecord(block.props) ? block.props : {};
      for (const key of ["url", "src"] as const) {
        const raw = props[key];
        if (typeof raw === "string") {
          const mediaId = extractMediaIdFromUrl(raw);
          if (mediaId) {
            ids.add(mediaId);
          }
        }
      }
      if (Array.isArray(block.children)) {
        walk(block.children);
      }
    }
  };
  walk(blocks);
  return [...ids];
}

export function inlinePlainText(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }
  const parts: string[] = [];
  for (const item of content) {
    if (!isRecord(item)) {
      continue;
    }
    if (typeof item.text === "string") {
      parts.push(item.text);
    }
    if (Array.isArray(item.content)) {
      parts.push(inlinePlainText(item.content));
    }
  }
  return parts.join("");
}

export function blockNotePlainText(body: unknown): string {
  const blocks = parseBlockNoteBody(body);
  if (!blocks) {
    return "";
  }
  const parts: string[] = [];
  const walkBlocks = (items: BlockNoteBlock[]) => {
    for (const block of items) {
      if (isTableContent(block.content)) {
        for (const row of block.content.rows) {
          if (!row || !Array.isArray(row.cells)) {
            continue;
          }
          const cellTexts = row.cells
            .map((cell) => inlinePlainText(extractTableCellInline(cell)).trim())
            .filter(Boolean);
          if (cellTexts.length > 0) {
            parts.push(cellTexts.join(" | "));
          }
        }
      } else {
        const text = inlinePlainText(block.content).trim();
        if (text) {
          parts.push(text);
        }
      }
      if (block.type === "image" && isRecord(block.props)) {
        const caption = typeof block.props.caption === "string" ? block.props.caption.trim() : "";
        const alt = typeof block.props.alt === "string" ? block.props.alt.trim() : "";
        if (caption) {
          parts.push(caption);
        } else if (alt) {
          parts.push(alt);
        }
      }
      if (block.children) {
        walkBlocks(block.children);
      }
    }
  };
  walkBlocks(blocks);
  return parts.join(" ").trim();
}

export type FormFieldType = "text" | "checkbox" | "select";

export type FormFieldDefinition = {
  id: string;
  type: FormFieldType;
  label: string;
  required: boolean;
  options: string[];
};

export type FormBody = {
  blocks: BlockNoteBlock[];
  fields: FormFieldDefinition[];
};

export function parseFormBody(value: unknown): FormBody | null {
  if (!isRecord(value)) {
    return null;
  }
  const blocks = parseBlockNoteBody(value.blocks);
  if (!blocks || !Array.isArray(value.fields)) {
    return null;
  }
  const fields: FormFieldDefinition[] = [];
  for (const field of value.fields) {
    if (!isRecord(field) || typeof field.id !== "string" || typeof field.label !== "string") {
      return null;
    }
    if (field.type !== "text" && field.type !== "checkbox" && field.type !== "select") {
      return null;
    }
    const options = Array.isArray(field.options)
      ? field.options.filter((option): option is string => typeof option === "string")
      : [];
    fields.push({
      id: field.id,
      type: field.type,
      label: field.label,
      required: field.required === true,
      options,
    });
  }
  return { blocks, fields };
}

export function emptyFormBody(): FormBody {
  return { blocks: EMPTY_BLOCKNOTE_BODY, fields: [] };
}
