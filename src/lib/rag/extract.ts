import { CanvasFactory } from "pdf-parse/worker";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import { blockNotePlainText, parseBlockNoteBody, type BlockNoteBlock } from "@/lib/blocknote-content";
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

function inlineText(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }
  const parts: string[] = [];
  for (const item of content) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const record = item as { text?: unknown; content?: unknown };
    if (typeof record.text === "string") {
      parts.push(record.text);
    }
    if (record.content) {
      parts.push(inlineText(record.content));
    }
  }
  return parts.join("");
}

export function extractArticleText(input: { title: string; perex: string; body: unknown }): string {
  const blocks = parseBlockNoteBody(input.body) ?? [];
  const lines: string[] = [];
  const walk = (items: BlockNoteBlock[]) => {
    for (const block of items) {
      const text = inlineText(block.content).trim();
      if (text) {
        lines.push(`${headingPrefix(block)}${text}`);
      }
      if (block.children) {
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
