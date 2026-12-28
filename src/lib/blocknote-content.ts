import { isSafeContentUrl } from "@/lib/safe-url";

export type BlockNoteInline =
  | { type: "text"; text: string; styles?: Record<string, unknown> }
  | { type: "link"; href: string; content: BlockNoteInline[] }
  | { type: string; [key: string]: unknown };

export type BlockNoteBlock = {
  id?: string;
  type: string;
  props?: Record<string, unknown>;
  content?: BlockNoteInline[] | string;
  children?: BlockNoteBlock[];
};

export const EMPTY_BLOCKNOTE_BODY: BlockNoteBlock[] = [
  {
    type: "paragraph",
    content: [],
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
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

function collectUnsafeUrls(blocks: BlockNoteBlock[], issues: string[]): void {
  for (const block of blocks) {
    const props = block.props ?? {};
    for (const key of ["url", "href", "src"]) {
      const raw = props[key];
      if (typeof raw === "string" && raw.trim() && !isSafeContentUrl(raw)) {
        issues.push(raw);
      }
    }
    if (Array.isArray(block.content)) {
      collectInlineUrls(block.content, issues);
    }
    if (Array.isArray(block.children)) {
      collectUnsafeUrls(block.children, issues);
    }
  }
}

function collectInlineUrls(content: BlockNoteInline[], issues: string[]): void {
  for (const item of content) {
    if (item.type === "link" && typeof item.href === "string" && item.href.trim() && !isSafeContentUrl(item.href)) {
      issues.push(item.href);
    }
    if (Array.isArray((item as { content?: unknown }).content)) {
      collectInlineUrls((item as { content: BlockNoteInline[] }).content, issues);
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

export function blockNotePlainText(body: unknown): string {
  const blocks = parseBlockNoteBody(body);
  if (!blocks) {
    return "";
  }
  const parts: string[] = [];
  const walkInline = (content: unknown) => {
    if (typeof content === "string") {
      parts.push(content);
      return;
    }
    if (!Array.isArray(content)) {
      return;
    }
    for (const item of content) {
      if (!isRecord(item)) {
        continue;
      }
      if (typeof item.text === "string") {
        parts.push(item.text);
      }
      if (Array.isArray(item.content)) {
        walkInline(item.content);
      }
    }
  };
  const walkBlocks = (items: BlockNoteBlock[]) => {
    for (const block of items) {
      walkInline(block.content);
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
