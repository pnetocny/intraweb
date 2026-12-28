import {
  RAG_CHUNK_OVERLAP_CHARS,
  RAG_CHUNK_TARGET_CHARS,
  RAG_MAX_CHUNKS_PER_ITEM,
} from "@/lib/rag/limits";

export type TextChunk = {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  heading: string | null;
};

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function splitOversized(block: string, target: number): string[] {
  if (block.length <= target) {
    return [block];
  }
  const parts: string[] = [];
  let start = 0;
  while (start < block.length) {
    let end = Math.min(start + target, block.length);
    if (end < block.length) {
      const slice = block.slice(start, end);
      const breakAt = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(" "), slice.lastIndexOf("."));
      if (breakAt >= Math.floor(target * 0.5)) {
        end = start + breakAt + 1;
      }
    }
    const piece = block.slice(start, end).trim();
    if (piece) {
      parts.push(piece);
    }
    if (end >= block.length) {
      break;
    }
    start = end;
  }
  return parts;
}

function splitIntoBlocks(text: string): Array<{ heading: string | null; body: string }> {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: Array<{ heading: string | null; body: string }> = [];
  let heading: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join("\n").trim();
    if (body) {
      blocks.push({ heading, body });
    }
    buffer = [];
  };

  for (const line of lines) {
    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(line.trim());
    if (headingMatch?.[2]) {
      flush();
      heading = headingMatch[2].trim();
      buffer.push(heading);
      continue;
    }
    if (line.trim() === "") {
      flush();
      continue;
    }
    buffer.push(line);
  }
  flush();
  return blocks;
}

export function chunkText(
  text: string,
  options?: { targetChars?: number; overlapChars?: number; maxChunks?: number },
): TextChunk[] {
  const target = options?.targetChars ?? RAG_CHUNK_TARGET_CHARS;
  const overlap = options?.overlapChars ?? RAG_CHUNK_OVERLAP_CHARS;
  const maxChunks = options?.maxChunks ?? RAG_MAX_CHUNKS_PER_ITEM;
  const source = text.replace(/\r\n/g, "\n").trim();
  if (!source) {
    return [];
  }

  const units: Array<{ heading: string | null; text: string }> = [];
  for (const block of splitIntoBlocks(source)) {
    for (const piece of splitOversized(block.body, target)) {
      units.push({ heading: block.heading, text: piece });
    }
  }

  const packed: Array<{ heading: string | null; text: string }> = [];
  let current = "";
  let currentHeading: string | null = null;

  const pushCurrent = () => {
    const value = current.trim();
    if (value) {
      packed.push({ heading: currentHeading, text: value });
    }
    current = "";
  };

  for (const unit of units) {
    if (!current) {
      current = unit.text;
      currentHeading = unit.heading;
      continue;
    }
    if (current.length + 2 + unit.text.length <= target) {
      current = `${current}\n\n${unit.text}`;
      continue;
    }
    pushCurrent();
    current = unit.text;
    currentHeading = unit.heading;
  }
  pushCurrent();

  const overlapped: Array<{ heading: string | null; text: string }> = [];
  for (let index = 0; index < packed.length; index += 1) {
    const item = packed[index]!;
    if (index === 0 || overlap <= 0) {
      overlapped.push(item);
      continue;
    }
    const previous = packed[index - 1]!.text;
    const prefix = previous.slice(Math.max(0, previous.length - overlap)).trim();
    const combined = prefix && !item.text.startsWith(prefix) ? `${prefix}\n${item.text}` : item.text;
    overlapped.push({ heading: item.heading, text: combined });
  }

  return overlapped.slice(0, maxChunks).map((item, chunkIndex) => ({
    chunkIndex,
    content: item.text,
    tokenCount: estimateTokens(item.text),
    heading: item.heading,
  }));
}
