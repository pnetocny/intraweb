import mammoth from "mammoth";
import {
  importExtensionOf,
  isAllowedImportExtension,
} from "@/lib/blocknote-import";

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripHtmlTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, ""));
}

function htmlInlineToMarkdown(html: string): string {
  const withoutDangerous = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "");

  return decodeEntities(
    withoutDangerous
      .replace(/<img\b[^>]*alt\s*=\s*["']([^"']*)["'][^>]*>/gi, (_m, alt: string) =>
        alt.trim() ? `[OBRÁZEK: ${alt.trim()}]` : "[OBRÁZEK]",
      )
      .replace(/<img\b[^>]*>/gi, "[OBRÁZEK]")
      .replace(
        /<a\s+[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
        (_m, href: string, inner: string) => {
          const cleanHref = decodeEntities(href).trim();
          const cleanLabel = stripHtmlTags(inner).trim() || cleanHref;
          return `[${cleanLabel}](${cleanHref})`;
        },
      )
      .replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_m, inner: string) => {
        const clean = stripHtmlTags(inner).trim();
        return clean ? `**${clean}**` : "";
      })
      .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => {
        const clean = stripHtmlTags(inner).trim();
        return clean ? `\`${clean}\`` : "";
      })
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+/g, " ")
    .trim();
}

function htmlToMarkdown(html: string): string {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "");

  const lines: string[] = [];
  const blockPattern =
    /<h([1-4])[^>]*>([\s\S]*?)<\/h\1>|<blockquote[^>]*>([\s\S]*?)<\/blockquote>|<pre[^>]*>([\s\S]*?)<\/pre>|<ul[^>]*>([\s\S]*?)<\/ul>|<ol[^>]*>([\s\S]*?)<\/ol>|<p[^>]*>([\s\S]*?)<\/p>/gi;
  let match = blockPattern.exec(cleaned);
  while (match) {
    if (match[1] && match[2] !== undefined) {
      const level = Number(match[1]);
      const text = htmlInlineToMarkdown(match[2]);
      if (text) {
        lines.push(`${"#".repeat(level)} ${text}`, "");
      }
    } else if (match[3] !== undefined) {
      const text = htmlInlineToMarkdown(match[3].replace(/<\/?p[^>]*>/gi, " "));
      if (text) {
        lines.push(`> ${text}`, "");
      }
    } else if (match[4] !== undefined) {
      const code = stripHtmlTags(match[4]).trim();
      if (code) {
        lines.push("```", code, "```", "");
      }
    } else if (match[5] !== undefined) {
      const items = match[5].match(/<li[^>]*>[\s\S]*?<\/li>/gi) ?? [];
      for (const item of items) {
        const text = htmlInlineToMarkdown(item.replace(/<\/?li[^>]*>/gi, ""));
        if (text) {
          lines.push(`- ${text}`);
        }
      }
      if (items.length > 0) {
        lines.push("");
      }
    } else if (match[6] !== undefined) {
      const items = match[6].match(/<li[^>]*>[\s\S]*?<\/li>/gi) ?? [];
      items.forEach((item, index) => {
        const text = htmlInlineToMarkdown(item.replace(/<\/?li[^>]*>/gi, ""));
        if (text) {
          lines.push(`${index + 1}. ${text}`);
        }
      });
      if (items.length > 0) {
        lines.push("");
      }
    } else if (match[7] !== undefined) {
      const text = htmlInlineToMarkdown(match[7]);
      if (text) {
        lines.push(text, "");
      }
    }
    match = blockPattern.exec(cleaned);
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function looksLikeZip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function sanitizePlainText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

export async function parseImportSourceFile(input: {
  fileName: string;
  bytes: Uint8Array;
}): Promise<{ ok: true; text: string } | { ok: false; issue: string }> {
  const extension = importExtensionOf(input.fileName);
  if (!isAllowedImportExtension(extension)) {
    return { ok: false, issue: "unsupported_extension" };
  }
  if (input.bytes.byteLength === 0) {
    return { ok: false, issue: "empty_file" };
  }

  if (extension === ".docx") {
    if (!looksLikeZip(input.bytes)) {
      return { ok: false, issue: "content_mismatch" };
    }
    try {
      const converted = await mammoth.convertToHtml({ buffer: Buffer.from(input.bytes) });
      const text = sanitizePlainText(htmlToMarkdown(converted.value));
      if (!text) {
        return { ok: false, issue: "empty_file" };
      }
      return { ok: true, text };
    } catch {
      return { ok: false, issue: "parse_failed" };
    }
  }

  const decoded = new TextDecoder("utf-8", { fatal: false }).decode(input.bytes);
  const text = sanitizePlainText(decoded);
  if (!text) {
    return { ok: false, issue: "empty_file" };
  }
  return { ok: true, text };
}
