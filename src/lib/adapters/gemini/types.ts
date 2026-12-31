export const GEMINI_EMBEDDING_DIMENSIONS = 768;
export const GEMINI_MOCK_LABEL = "Ukázkový režim (mock) — bez Gemini API";

export type GeminiMode = "mock" | "live";

export type GeminiChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type GeminiContextChunk = {
  chunkId: string;
  title: string;
  href: string;
  content: string;
};

export type GeminiChatInput = {
  system: string;
  messages: GeminiChatMessage[];
  contextChunks: GeminiContextChunk[];
};

export type GeminiChatResult = {
  text: string;
  usage: {
    promptTokens: number | null;
    completionTokens: number | null;
  };
  usedChunkIds?: string[];
  notFound?: boolean;
};

export type GeminiEmbedKind = "query" | "document";

export interface GeminiAdapter {
  embed(texts: string[], kind?: GeminiEmbedKind): Promise<number[][]>;
  chat(input: GeminiChatInput): Promise<GeminiChatResult>;
}

export class GeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiConfigError";
  }
}

export class GeminiDimensionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiDimensionError";
  }
}
