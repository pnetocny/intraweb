import { CanvasFactory } from "pdf-parse/worker";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import {
  blockNotePlainText,
  extractTableCellInline,
  inlinePlainText,
  isTableContent,
  parseBlockNoteBody,
  type BlockNoteBlock,
} from "@/lib/blocknote-content";
import { calloutVariantLabel, isCalloutVariant } from "@/lib/prose-tokens";
import { clipExtractedText, getRagMaxFileBytes } from "@/lib/rag/limits";

export class RagExtractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RagExtractError";
  }
}

function headingPrefix(block: BlockNoteBlock): string {
  if (block.type !== "heading") {
    return "";
  }
  const levelRaw = block.props?.level;
  const level = typeof levelRaw === "number" && levelRaw >= 1 && levelRaw <= 6 ? levelRaw : 2;
  return `${"#".repeat(level)} `;
}

export function extractArticleText(input: { title: string; perex: string; body: unknown }): string {
  const blocks = parseBlockNoteBody(input.body) ?? [];
  const lines: string[] = [];
  const walk = (items: BlockNoteBlock[]) => {
    for (const block of items) {
      if (block.type === "table" && isTableContent(block.content)) {
        const tableLines: string[] = [];
        for (const row of block.content.rows) {
          if (!row || !Array.isArray(row.cells)) {
            continue;
          }
          const cells = row.cells.map((cell) => inlinePlainText(extractTableCellInline(cell)).trim());
          if (cells.some(Boolean)) {
            tableLines.push(cells.join(" | "));
          }
        }
        if (tableLines.length > 0) {
          lines.push(tableLines.join("\n"));
        }
      } else if (block.type === "image") {
        const caption = typeof block.props?.caption === "string" ? block.props.caption.trim() : "";
        const alt = typeof block.props?.alt === "string" ? block.props.alt.trim() : "";
        const parts = [caption, alt && alt !== caption ? alt : ""].filter(Boolean);
        if (parts.length > 0) {
          lines.push(`[Obrázek: ${parts.join(" — ")}]`);
        }
      } else if (block.type === "callout") {
        const variant = isCalloutVariant(block.props?.variant) ? block.props.variant : "info";
        const text = inlinePlainText(block.content).trim();
        if (text) {
          lines.push(`[${calloutVariantLabel(variant)}] ${text}`);
        }
      } else if (block.type === "quote") {
        const text = inlinePlainText(block.content).trim();
        if (text) {
          lines.push(`> ${text}`);
        }
      } else if (block.type !== "divider") {
        const text = inlinePlainText(block.content).trim();
        if (text) {
          lines.push(`${headingPrefix(block)}${text}`);
        }
      }

      if (Array.isArray(block.children) && block.children.length > 0) {
        walk(block.children);
      }
    }
  };
  walk(blocks);
  const bodyText = lines.join("\n\n") || blockNotePlainText(input.body);
  return clipExtractedText([input.title, input.perex, bodyText].filter(Boolean).join("\n\n"));
}

async function extractPdf(bytes: Uint8Array): Promise<string> {
  const parser = new PDFParse({ data: bytes, CanvasFactory });
  try {
    const result = await parser.getText();
    return result.text ?? "";
  } finally {
    await parser.destroy();
  }
}

async function extractDocx(bytes: Uint8Array): Promise<string> {
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return result.value ?? "";
}

function extractXlsx(bytes: Uint8Array): string {
  const workbook = XLSX.read(bytes, { type: "buffer", cellDates: false, raw: false });
  const parts: string[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) {
      continue;
    }
    parts.push(`# ${sheetName}`);
    parts.push(XLSX.utils.sheet_to_csv(sheet));
  }
  return parts.join("\n");
}

function extractTxt(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

export async function extractDocumentText(input: {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}): Promise<string> {
  if (input.bytes.byteLength === 0) {
    throw new RagExtractError("Soubor je prázdný.");
  }
  if (input.bytes.byteLength > getRagMaxFileBytes()) {
    throw new RagExtractError("Soubor překročil povolený limit velikosti.");
  }

  const lower = input.fileName.toLowerCase();
  try {
    let text = "";
    if (lower.endsWith(".pdf") || input.mimeType === "application/pdf") {
      text = await extractPdf(input.bytes);
    } else if (
      lower.endsWith(".docx") ||
      input.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      text = await extractDocx(input.bytes);
    } else if (
      lower.endsWith(".xlsx") ||
      input.mimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ) {
      text = extractXlsx(input.bytes);
    } else if (lower.endsWith(".txt") || input.mimeType.startsWith("text/plain")) {
      text = extractTxt(input.bytes);
    } else {
      throw new RagExtractError("Nepodporovaný typ souboru pro RAG extrakci.");
    }
    return clipExtractedText(text);
  } catch (error) {
    if (error instanceof RagExtractError) {
      throw error;
    }
    throw new RagExtractError("Soubor se nepodařilo bezpečně přečíst. Může být poškozený.");
  }
}
