import { liveGeminiAdapter, readGeminiLiveConfig } from "@/lib/adapters/gemini/live";
import { mockGeminiAdapter } from "@/lib/adapters/gemini/mock";
import {
  GeminiConfigError,
  type GeminiAdapter,
  type GeminiMode,
} from "@/lib/adapters/gemini/types";

export type {
  GeminiAdapter,
  GeminiChatInput,
  GeminiChatMessage,
  GeminiChatResult,
  GeminiContextChunk,
  GeminiEmbedKind,
  GeminiMode,
  GeminiToolDeclaration,
  GeminiToolHandler,
  GeminiToolParameterProperty,
} from "@/lib/adapters/gemini/types";
export {
  GEMINI_EMBEDDING_DIMENSIONS,
  GEMINI_MOCK_LABEL,
  GeminiConfigError,
  GeminiDimensionError,
} from "@/lib/adapters/gemini/types";
export { assertEmbeddingDimensions, formatVectorLiteral, readEmbeddingDimensions } from "@/lib/adapters/gemini/dimensions";
export { formatGeminiErrorCzech, isTransientGeminiError } from "@/lib/adapters/gemini/errors";
export { mockGeminiAdapter, buildMockChatAnswer } from "@/lib/adapters/gemini/mock";
export { liveGeminiAdapter, readGeminiLiveConfig } from "@/lib/adapters/gemini/live";

export function getGeminiMode(): GeminiMode {
  const mode = (process.env.GEMINI_MODE ?? "mock").trim().toLowerCase();
  if (mode === "mock" || mode === "live") {
    return mode;
  }
  throw new GeminiConfigError("GEMINI_MODE musí být mock nebo live.");
}

export function getGeminiAdapter(): GeminiAdapter {
  const mode = getGeminiMode();
  if (mode === "live") {
    readGeminiLiveConfig();
    return liveGeminiAdapter;
  }
  return mockGeminiAdapter;
}

export function isGeminiMockMode(): boolean {
  return getGeminiMode() === "mock";
}
