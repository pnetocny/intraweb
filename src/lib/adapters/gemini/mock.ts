import { createHash } from "node:crypto";
import { assertEmbeddingDimensions } from "@/lib/adapters/gemini/dimensions";
import {
  GEMINI_EMBEDDING_DIMENSIONS,
  GEMINI_MOCK_LABEL,
  type GeminiAdapter,
  type GeminiChatInput,
  type GeminiChatResult,
} from "@/lib/adapters/gemini/types";

function mockVectorFromText(text: string): number[] {
  const values: number[] = [];
  let seed = text;
  while (values.length < GEMINI_EMBEDDING_DIMENSIONS) {
    const digest = createHash("sha256").update(seed).digest();
    for (let index = 0; index < digest.length && values.length < GEMINI_EMBEDDING_DIMENSIONS; index += 1) {
      values.push((digest[index]! / 255) * 2 - 1);
    }
    seed = digest.toString("hex");
  }
  return assertEmbeddingDimensions(values, "mock embedding");
}

function excerpt(text: string, max = 280): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) {
    return normalized;
  }
  return `${normalized.slice(0, max - 1).trimEnd()}…`;
}

export function buildMockChatAnswer(input: GeminiChatInput): string {
  if (input.contextChunks.length === 0) {
    return [
      GEMINI_MOCK_LABEL,
      "",
      "V dostupných firemních podkladech jsem k tomuto dotazu nenašel žádnou oprávněnou informaci.",
    ].join("\n");
  }

  const lines = [
    GEMINI_MOCK_LABEL,
    "",
    "Na základě nalezených oprávněných podkladů:",
    "",
  ];
  for (const chunk of input.contextChunks) {
    lines.push(`• ${chunk.title}: ${excerpt(chunk.content)}`);
  }
  return lines.join("\n");
}

export const mockGeminiAdapter: GeminiAdapter = {
  async embed(texts) {
    return texts.map((text) => mockVectorFromText(text));
  },
  async chat(input): Promise<GeminiChatResult> {
    const notFound = input.contextChunks.length === 0;
    return {
      text: buildMockChatAnswer(input),
      usage: { promptTokens: null, completionTokens: null },
      usedChunkIds: notFound ? [] : input.contextChunks.map((chunk) => chunk.chunkId),
      notFound,
    };
  },
};
