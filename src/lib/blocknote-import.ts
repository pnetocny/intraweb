import mammoth from "mammoth";
import {
  EMPTY_BLOCKNOTE_BODY,
  validateBlockNoteContent,
  type BlockNoteBlock,
  type BlockNoteInline,
} from "@/lib/blocknote-content";
import { isSafeLinkUrl } from "@/lib/safe-url";

const IMPORT_EXTENSIONS = new Set([".docx", ".md", ".txt"]);

export function importExtensionOf(fileName: string): string {
  const base = fileName.trim().toLowerCase();
  const index = base.lastIndexOf(".");
  if (index <= 0 || index === base.length - 1) {
    return "";
  }
  return base.slice(index);
}

export function isAllowedImportExtension(extension: string): boolean {
  return IMPORT_EXTENSIONS.has(extension);
}

function textInline(text: string, styles: Record<string, unknown> = {}): BlockNoteInline {
  return { type: "text", text, styles };
}

function paragraph(content: BlockNoteInline[]): BlockNoteBlock {
  return { type: "paragraph", content };
}

function heading(level: 1 | 2 | 3 | 4, content: BlockNoteInline[]): BlockNoteBlock {
  return { type: "heading", props: { level, textAlignment: "left" }, content };
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, ""));
}

export function parseInlineMarkdown(text: string): BlockNoteInline[] {
  const output: BlockNoteInline[] = [];
  const pattern = /\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*/g;
  let lastIndex = 0;
  let match = pattern.exec(text);
  while (match) {
    if (match.index > lastIndex) {
      output.push(textInline(text.slice(lastIndex, match.index)));
    }
    if (match[1] !== undefined && match[2] !== undefined) {
      const href = match[2].trim();
      if (isSafeLinkUrl(href)) {
        output.push({ type: "link", href, content: [textInline(match[1])] });
      } else {
        output.push(textInline(match[1]));
      }
    } else if (match[3] !== undefined) {
      output.push(textInline(match[3], { code: true }));
    } else if (match[4] !== undefined) {
      output.push(textInline(match[4], { bold: true }));
    }
    lastIndex = match.index + match[0].length;
    match = pattern.exec(text);
  }
  if (lastIndex < text.length) {
    output.push(textInline(text.slice(lastIndex)));
  }
  return output.length > 0 ? output : [textInline("")];
}

function parseHtmlInline(html: string): BlockNoteInline[] {
  const output: BlockNoteInline[] = [];
  const pattern = /<a\s+[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>|<code>([\s\S]*?)<\/code>|<strong>([\s\S]*?)<\/strong>|<b>([\s\S]*?)<\/b>/gi;
  let lastIndex = 0;
  let match = pattern.exec(html);
  while (match) {
    if (match.index > lastIndex) {
      const plain = stripTags(html.slice(lastIndex, match.index));
      if (plain) {
        output.push(textInline(plain));
      }
    }
    if (match[1] !== undefined && match[2] !== undefined) {
      const href = decodeEntities(match[1]).trim();
      const label = stripTags(match[2]);
      if (isSafeLinkUrl(href)) {
        output.push({ type: "link", href, content: [textInline(label)] });
      } else if (label) {
        output.push(textInline(label));
      }
    } else if (match[3] !== undefined) {
      output.push(textInline(stripTags(match[3]), { code: true }));
    } else {
      output.push(textInline(stripTags(match[4] ?? match[5] ?? ""), { bold: true }));
    }
    lastIndex = match.index + match[0].length;
    match = pattern.exec(html);
  }
  if (lastIndex < html.length) {
    const plain = stripTags(html.slice(lastIndex));
    if (plain) {
      output.push(textInline(plain));
    }
  }
  return output.length > 0 ? output : [textInline("")];
}

export function markdownToBlockNote(markdown: string): BlockNoteBlock[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: BlockNoteBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (!line.trim()) {
      index += 1;
      continue;
    }
    if (line.startsWith("```")) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? "").startsWith("```")) {
        code.push(lines[index] ?? "");
        index += 1;
      }
      blocks.push({ type: "codeBlock", content: code.join("\n") });
      index += 1;
      continue;
    }
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(line);
    if (headingMatch?.[1] && headingMatch[2]) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      blocks.push(heading(level, parseInlineMarkdown(headingMatch[2].trim())));
      index += 1;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index] ?? "")) {
        quote.push((lines[index] ?? "").replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push({ type: "quote", content: parseInlineMarkdown(quote.join(" ")) });
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index] ?? "")) {
        blocks.push({
          type: "bulletListItem",
          content: parseInlineMarkdown((lines[index] ?? "").replace(/^\s*[-*+]\s+/, "")),
        });
        index += 1;
      }
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index] ?? "")) {
        blocks.push({
          type: "numberedListItem",
          content: parseInlineMarkdown((lines[index] ?? "").replace(/^\s*\d+\.\s+/, "")),
        });
        index += 1;
      }
      continue;
    }
    const paragraphLines = [line];
    index += 1;
    while (
      index < lines.length &&
      (lines[index] ?? "").trim() &&
      !/^(#{1,4})\s+/.test(lines[index] ?? "") &&
      !/^>\s?/.test(lines[index] ?? "") &&
      !/^\s*[-*+]\s+/.test(lines[index] ?? "") &&
      !/^\s*\d+\.\s+/.test(lines[index] ?? "") &&
      !(lines[index] ?? "").startsWith("```")
    ) {
      paragraphLines.push(lines[index] ?? "");
      index += 1;
    }
    blocks.push(paragraph(parseInlineMarkdown(paragraphLines.join(" "))));
  }
  return blocks.length > 0 ? blocks : EMPTY_BLOCKNOTE_BODY;
}

export function htmlToBlockNote(html: string): BlockNoteBlock[] {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "");
  const blocks: BlockNoteBlock[] = [];
  const pattern =
    /<h([1-4])[^>]*>([\s\S]*?)<\/h\1>|<blockquote[^>]*>([\s\S]*?)<\/blockquote>|<pre[^>]*>([\s\S]*?)<\/pre>|<ul[^>]*>([\s\S]*?)<\/ul>|<ol[^>]*>([\s\S]*?)<\/ol>|<p[^>]*>([\s\S]*?)<\/p>/gi;
  let match = pattern.exec(cleaned);
  while (match) {
    if (match[1] && match[2] !== undefined) {
      blocks.push(heading(Number(match[1]) as 1 | 2 | 3 | 4, parseHtmlInline(match[2])));
    } else if (match[3] !== undefined) {
      blocks.push({ type: "quote", content: parseHtmlInline(match[3].replace(/<\/?p[^>]*>/gi, " ")) });
    } else if (match[4] !== undefined) {
      blocks.push({ type: "codeBlock", content: stripTags(match[4]) });
    } else if (match[5] !== undefined) {
      const items = match[5].match(/<li[^>]*>[\s\S]*?<\/li>/gi) ?? [];
      for (const item of items) {
        blocks.push({ type: "bulletListItem", content: parseHtmlInline(item.replace(/<\/?li[^>]*>/gi, "")) });
      }
    } else if (match[6] !== undefined) {
      const items = match[6].match(/<li[^>]*>[\s\S]*?<\/li>/gi) ?? [];
      for (const item of items) {
        blocks.push({ type: "numberedListItem", content: parseHtmlInline(item.replace(/<\/?li[^>]*>/gi, "")) });
      }
    } else if (match[7] !== undefined) {
      blocks.push(paragraph(parseHtmlInline(match[7])));
    }
    match = pattern.exec(cleaned);
  }
  return blocks.length > 0 ? blocks : EMPTY_BLOCKNOTE_BODY;
}

function sanitizeInline(content: unknown): BlockNoteInline[] {
  if (!Array.isArray(content)) {
    return [];
  }
  const output: BlockNoteInline[] = [];
  for (const item of content) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const inline = item as BlockNoteInline;
    if (inline.type === "link" && typeof inline.href === "string") {
      if (isSafeLinkUrl(inline.href)) {
        output.push({
          type: "link",
          href: inline.href,
          content: sanitizeInline(inline.content),
        });
      } else {
        output.push(...sanitizeInline(inline.content));
      }
      continue;
    }
    output.push(inline);
  }
  return output;
}

export function sanitizeImportedBlocks(blocks: BlockNoteBlock[]): BlockNoteBlock[] {
  return blocks.map((block) => ({
    ...block,
    content: Array.isArray(block.content) ? sanitizeInline(block.content) : block.content,
    children: block.children ? sanitizeImportedBlocks(block.children) : block.children,
  }));
}

export async function importEditorFile(input: {
  fileName: string;
  bytes: Uint8Array;
}): Promise<{ ok: true; blocks: BlockNoteBlock[] } | { ok: false; issue: string }> {
  const extension = importExtensionOf(input.fileName);
  if (!isAllowedImportExtension(extension)) {
    return { ok: false, issue: "unsupported_extension" };
  }
  if (input.bytes.byteLength === 0) {
    return { ok: false, issue: "empty_file" };
  }

  let blocks: BlockNoteBlock[];
  if (extension === ".docx") {
    const converted = await mammoth.convertToHtml({ buffer: Buffer.from(input.bytes) });
    blocks = htmlToBlockNote(converted.value);
  } else {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(input.bytes);
    blocks = markdownToBlockNote(text);
  }

  const sanitized = sanitizeImportedBlocks(blocks);
  const validation = validateBlockNoteContent(sanitized);
  if (!validation.ok) {
    return { ok: false, issue: validation.issue };
  }
  return { ok: true, blocks: sanitized };
}
