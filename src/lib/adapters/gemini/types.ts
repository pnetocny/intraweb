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
  sourceLabel?: "Aktualita" | "Dokument" | "Stránka";
  entityType?: "PAGE" | "ARTICLE" | "DOCUMENT";
  updatedAtIso?: string | null;
  publishedAtIso?: string | null;
  fileName?: string | null;
};

export type GeminiToolParameterProperty = {
  type: "STRING" | "INTEGER" | "BOOLEAN";
  description: string;
  enum?: string[];
};

export type GeminiToolDeclaration = {
  name: string;
  description: string;
  parameters: {
    type: "OBJECT";
    properties: Record<string, GeminiToolParameterProperty>;
    required?: string[];
  };
};

export type GeminiToolHandler = {
  declarations: GeminiToolDeclaration[];
  execute: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;
  maxCalls?: number;
};

export type GeminiChatInput = {
  system: string;
  messages: GeminiChatMessage[];
  contextChunks: GeminiContextChunk[];
  tools?: GeminiToolHandler;
};

export type GeminiChatResult = {
  text: string;
  usage: {
    promptTokens: number | null;
    completionTokens: number | null;
  };
  usedChunkIds?: string[];
  usedTools?: string[];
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
