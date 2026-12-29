import { prisma } from "@/lib/db";
import { isModuleEnabled } from "@/lib/modules";
import type { CurrentUser } from "@/lib/current-user";
import {
  GEMINI_MOCK_LABEL,
  GeminiConfigError,
  getGeminiAdapter,
  getGeminiMode,
} from "@/lib/adapters/gemini";
import { RAG_MAX_QUERY_CHARS } from "@/lib/rag/limits";
import { RAG_SYSTEM_PROMPT, wrapRetrievedContext } from "@/lib/rag/prompt";
import { searchRagChunks, type RagSearchHit } from "@/lib/rag/search";
import { consumeChatRateLimit } from "@/lib/rag/rate-limit";

export type ChatSource = {
  title: string;
  href: string;
  kind: "article" | "document";
};

export type ChatAnswer = {
  text: string;
  mock: boolean;
  mockLabel: string | null;
  sources: ChatSource[];
  chunkIds: string[];
};

export class ChatbotDisabledError extends Error {
  constructor() {
    super("MODULE_DISABLED");
    this.name = "ChatbotDisabledError";
  }
}

export class ChatRateLimitedError extends Error {
  constructor() {
    super("RATE_LIMITED");
    this.name = "ChatRateLimitedError";
  }
}

export class ChatValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatValidationError";
  }
}

function uniqueSources(hits: RagSearchHit[]): ChatSource[] {
  const seen = new Set<string>();
  const sources: ChatSource[] = [];
  for (const hit of hits) {
    if (seen.has(hit.href)) {
      continue;
    }
    seen.add(hit.href);
    sources.push({
      title: hit.title,
      href: hit.href,
      kind: hit.articleId ? "article" : "document",
    });
  }
  return sources;
}

function appendSources(text: string, sources: ChatSource[]): string {
  if (sources.length === 0) {
    return text;
  }
  const lines = sources.map((source) => `- ${source.title}: ${source.href}`);
  return `${text.trim()}\n\nZdroje:\n${lines.join("\n")}`;
}

export async function answerChat(input: {
  user: CurrentUser;
  message: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  tagSlugs?: string[];
}): Promise<ChatAnswer> {
  const enabled = await isModuleEnabled("chatbot");
  if (!enabled) {
    throw new ChatbotDisabledError();
  }

  const allowed = await consumeChatRateLimit(input.user.id);
  if (!allowed) {
    throw new ChatRateLimitedError();
  }

  const message = input.message.trim();
  if (!message) {
    throw new ChatValidationError("Zadejte dotaz.");
  }
  if (message.length > RAG_MAX_QUERY_CHARS) {
    throw new ChatValidationError("Dotaz je příliš dlouhý.");
  }

  const hits = await searchRagChunks({ user: input.user, query: message, tagSlugs: input.tagSlugs });
  const sources = uniqueSources(hits);
  const adapter = getGeminiAdapter();
  const mock = getGeminiMode() === "mock";
  const contextChunks = hits.map((hit) => ({
    chunkId: hit.chunkId,
    title: hit.title,
    href: hit.href,
    content: hit.content,
  }));

  const isolated = wrapRetrievedContext(contextChunks);
  const system = `${RAG_SYSTEM_PROMPT}\n\n${isolated}`;

  const result = await adapter.chat({
    system,
    messages: [...(input.history ?? []), { role: "user", content: message }],
    contextChunks,
  });

  const text = appendSources(result.text, sources);

  await prisma.auditLog.create({
    data: {
      actorId: input.user.id,
      action: "RAG_CHAT_QUERY",
      entityType: "DocumentChunk",
      payload: {
        queryLength: message.length,
        chunkIds: hits.map((hit) => hit.chunkId),
        mock,
      },
    },
  });

  return {
    text,
    mock,
    mockLabel: mock ? GEMINI_MOCK_LABEL : null,
    sources,
    chunkIds: hits.map((hit) => hit.chunkId),
  };
}

export { GeminiConfigError };
