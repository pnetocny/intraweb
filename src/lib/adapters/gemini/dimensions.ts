import { GEMINI_EMBEDDING_DIMENSIONS, GeminiDimensionError } from "@/lib/adapters/gemini/types";

export function readEmbeddingDimensions(): number {
  const raw = Number(process.env.GEMINI_EMBEDDING_DIMENSIONS ?? GEMINI_EMBEDDING_DIMENSIONS);
  if (!Number.isInteger(raw) || raw !== GEMINI_EMBEDDING_DIMENSIONS) {
    throw new GeminiDimensionError(
      `GEMINI_EMBEDDING_DIMENSIONS musí být ${GEMINI_EMBEDDING_DIMENSIONS} kvůli sloupci vector(${GEMINI_EMBEDDING_DIMENSIONS}).`,
    );
  }
  return GEMINI_EMBEDDING_DIMENSIONS;
}

export function assertEmbeddingDimensions(vector: number[], label = "embedding"): number[] {
  const expected = readEmbeddingDimensions();
  if (!Array.isArray(vector) || vector.length !== expected) {
    throw new GeminiDimensionError(
      `${label} musí mít dimenzi ${expected}, obdrženo ${Array.isArray(vector) ? vector.length : "neplatný vektor"}.`,
    );
  }
  for (const value of vector) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new GeminiDimensionError(`${label} obsahuje neplatnou složku.`);
    }
  }
  return vector;
}

export function formatVectorLiteral(vector: number[]): string {
  const checked = assertEmbeddingDimensions(vector);
  return `[${checked.join(",")}]`;
}
