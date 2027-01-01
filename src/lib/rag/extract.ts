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
import {
  clipExtractedText,
  getRagExtractTimeoutMs,
  getRagMaxFileBytes,
  getRagPdfMaxPages,
  getRagXlsxMaxCells,
  getRagXlsxMaxRows,
  getRagZipMaxEntries,
  getRagZipMaxRatio,
  getRagZipMaxUncompressedBytes,
} from "@/lib/rag/limits";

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

function extractMediaBlockLabel(block: BlockNoteBlock, kindLabel: string): string | null {
  const caption = typeof block.props?.caption === "string" ? block.props.caption.trim() : "";
  const name = typeof block.props?.name === "string" ? block.props.name.trim() : "";
  const alt = typeof block.props?.alt === "string" ? block.props.alt.trim() : "";
  const title = typeof block.props?.title === "string" ? block.props.title.trim() : "";
  const parts: string[] = [];
  for (const candidate of [name, caption, alt, title]) {
    if (candidate && !parts.includes(candidate)) {
      parts.push(candidate);
    }
  }
  if (parts.length === 0) {
    return null;
  }
  return `[${kindLabel}: ${parts.join(" — ")}]`;
}

export function extractBlockNoteDocumentText(input: {
  title: string;
  perex?: string | null;
  body: unknown;
}): string {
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
        const label = extractMediaBlockLabel(block, "Obrázek");
        if (label) {
          lines.push(label);
        }
      } else if (block.type === "file") {
        const label = extractMediaBlockLabel(block, "Soubor");
        if (label) {
          lines.push(label);
        }
      } else if (block.type === "video") {
        const label = extractMediaBlockLabel(block, "Video");
        if (label) {
          lines.push(label);
        }
      } else if (block.type === "audio") {
        const label = extractMediaBlockLabel(block, "Audio");
        if (label) {
          lines.push(label);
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
      } else if (block.type === "checkListItem") {
        const text = inlinePlainText(block.content).trim();
        if (text) {
          const checked = block.props?.checked === true ? "[x]" : "[ ]";
          lines.push(`${checked} ${text}`);
        }
      } else if (block.type === "documentList") {
        const title = typeof block.props?.title === "string" ? block.props.title.trim() : "";
        if (title) {
          lines.push(title);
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
  return clipExtractedText([input.title, input.perex ?? "", bodyText].filter(Boolean).join("\n\n"));
}

export function extractArticleText(input: { title: string; perex: string; body: unknown }): string {
  return extractBlockNoteDocumentText(input);
}

export function extractPageText(input: { title: string; description?: string | null; body: unknown }): string {
  return extractBlockNoteDocumentText({
    title: input.title,
    perex: input.description ?? "",
    body: input.body,
  });
}

/**
 * Kontrola ZIP struktury DOCX/XLSX před plnou dekompresí proti zip-bomb útokům.
 * Čte hlavičky Central Directory přímo z bufferu bez rozbalení dat.
 */
export function assertSafeZipArchive(bytes: Uint8Array): void {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buf.length < 22) {
    throw new RagExtractError("Soubor nemá platnou ZIP hlavičku.");
  }

  // Najdeme End of Central Directory (EOCD: 0x06054b50) od konce bufferu (max 65557 B komentář)
  const minOffset = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let pos = buf.length - 22; pos >= minOffset; pos -= 1) {
    if (buf.readUInt32LE(pos) === 0x06054b50) {
      eocdOffset = pos;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new RagExtractError("Soubor nemá platnou ZIP strukturu.");
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    throw new RagExtractError("Archiv dokumentu překročil bezpečnostní limit dekomprese.");
  }

  const maxEntries = getRagZipMaxEntries();
  if (totalEntries > maxEntries) {
    throw new RagExtractError("Archiv dokumentu obsahuje příliš mnoho položek.");
  }

  if (cdOffset + cdSize > buf.length) {
    throw new RagExtractError("Soubor má poškozený ZIP adresář.");
  }

  const maxUncompressed = getRagZipMaxUncompressedBytes();
  const maxRatio = getRagZipMaxRatio();
  let totalUncompressed = 0;
  let cursor = cdOffset;
  let inspected = 0;

  while (inspected < totalEntries && cursor + 46 <= cdOffset + cdSize) {
    if (buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new RagExtractError("Soubor má poškozenou hlavičku položky v ZIP archivu.");
    }
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);

    if (uncompressedSize === 0xffffffff || compressedSize === 0xffffffff) {
      throw new RagExtractError("Archiv dokumentu překročil bezpečnostní limit dekomprese.");
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > maxUncompressed) {
      throw new RagExtractError("Archiv dokumentu překročil bezpečnostní limit dekomprese.");
    }
    if (uncompressedSize > 1_048_576 && compressedSize > 0 && uncompressedSize / compressedSize > maxRatio) {
      throw new RagExtractError("Archiv dokumentu překročil povolený kompresní poměr (ochrana proti zip-bomb).");
    }

    cursor += 46 + nameLen + extraLen + commentLen;
    inspected += 1;
  }
}

async function withExtractTimeout<T>(task: Promise<T>): Promise<T> {
  const timeoutMs = getRagExtractTimeoutMs();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new RagExtractError("Extrakce dokumentu překročila povolený časový limit."));
    }, timeoutMs);
  });
  try {
    return await Promise.race([task, timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

async function extractPdf(bytes: Uint8Array): Promise<string> {
  const maxPages = getRagPdfMaxPages();
  const parser = new PDFParse({ data: bytes, CanvasFactory });
  try {
    const info = await parser.getInfo();
    if (info.total > maxPages) {
      throw new RagExtractError(
        `PDF dokument má ${info.total} stran, což překračuje povolený limit (${maxPages} stran).`,
      );
    }
    const result = await parser.getText();
    return result.text ?? "";
  } finally {
    await parser.destroy();
  }
}

async function extractDocx(bytes: Uint8Array): Promise<string> {
  assertSafeZipArchive(bytes);
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return result.value ?? "";
}

function extractXlsx(bytes: Uint8Array): string {
  assertSafeZipArchive(bytes);
  const maxRows = getRagXlsxMaxRows();
  const maxCells = getRagXlsxMaxCells();
  const workbook = XLSX.read(bytes, {
    type: "buffer",
    cellDates: false,
    raw: false,
    sheetRows: maxRows + 1,
  });

  const parts: string[] = [];
  let totalCells = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) {
      continue;
    }
    const ref = sheet["!ref"];
    if (ref) {
      const range = XLSX.utils.decode_range(ref);
      const rowCount = range.e.r - range.s.r + 1;
      if (rowCount > maxRows) {
        throw new RagExtractError(
          `List „${sheetName}“ v XLSX překročil povolený limit řádků (${maxRows}).`,
        );
      }
      const colCount = range.e.c - range.s.c + 1;
      const estimatedCells = rowCount * colCount;
      if (estimatedCells > maxCells) {
        let actualCells = 0;
        for (const key of Object.keys(sheet)) {
          if (!key.startsWith("!")) {
            actualCells += 1;
          }
        }
        totalCells += actualCells;
      } else {
        totalCells += estimatedCells;
      }
      if (totalCells > maxCells) {
        throw new RagExtractError(
          `Tabulka XLSX překročila povolený limit buněk (${maxCells}).`,
        );
      }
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
      text = await withExtractTimeout(extractPdf(input.bytes));
    } else if (
      lower.endsWith(".docx") ||
      input.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      text = await withExtractTimeout(extractDocx(input.bytes));
    } else if (
      lower.endsWith(".xlsx") ||
      input.mimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ) {
      text = await withExtractTimeout(Promise.resolve().then(() => extractXlsx(input.bytes)));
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
