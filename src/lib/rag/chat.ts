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
import { RAG_SYSTEM_PROMPT } from "@/lib/rag/prompt";
import { searchRagChunks, type RagSearchHit } from "@/lib/rag/search";
import { consumeChatRateLimit } from "@/lib/rag/rate-limit";

export type ChatSource = {
  title: string;
  href: string;
  kind: "article" | "document" | "page";
  sourceLabel: "Aktualita" | "Dokument" | "Stránka";
};

export type ChatAnswer = {
  text: string;
  mock: boolean;
  mockLabel: string | null;
  sources: ChatSource[];
  citations: ChatSource[];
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

const NOT_FOUND_PATTERNS = [
  /v dostupn[ýy]ch(?: firemn[íi]ch)? podkladech.*(?:nenach[áa]z[íi]|nena[šs]el|nebyla? nalezen|nen[íi])/i,
  /(?:informace|odpov[ěe][ďd]|údaje).*(?:se )?v (?:dostupn[ýy]ch|dodan[ýy]ch)(?: firemn[íi]ch)? (?:podkladech|zdroj[íi]ch) nenach[áa]z[íi]/i,
  /k tomuto dotazu (?:jsem )?nena[šs]el [žz][áa]dnou/i,
  /v dodan[ýy]ch podkladech (?:tato informace )?nen[íi]/i,
];

export function looksLikeNotFoundAnswer(text: string): boolean {
  const normalized = text.replace(/\s+/g, " ").trim();
  return NOT_FOUND_PATTERNS.some((pattern) => pattern.test(normalized));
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
      kind: hit.articleId ? "article" : hit.pageId ? "page" : "document",
      sourceLabel: hit.sourceLabel,
    });
  }
  return sources;
}

function appendSources(text: string, sources: ChatSource[]): string {
  if (sources.length === 0) {
    return text.trim();
  }
  const lines = sources.map((source) => `- [${source.sourceLabel}] ${source.title}: ${source.href}`);
  return `${text.trim()}\n\nZdroje:\n${lines.join("\n")}`;
}

function buildNotFoundText(mock: boolean): string {
  const body =
    "V dostupných firemních podkladech jsem k tomuto dotazu nenašel žádnou odpovídající informaci.";
  return mock ? `${GEMINI_MOCK_LABEL}\n\n${body}` : body;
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

  const mock = getGeminiMode() === "mock";
  const adapter = getGeminiAdapter();
  const hits = await searchRagChunks({ user: input.user, query: message, tagSlugs: input.tagSlugs });

  // Pokud žádný chunk neprošel prahem relevance, vůbec nevoláme LLM a vracíme prázdné citace.
  if (hits.length === 0) {
    await prisma.auditLog.create({
      data: {
        actorId: input.user.id,
        action: "RAG_CHAT_QUERY",
        entityType: "DocumentChunk",
        payload: {
          queryLength: message.length,
          chunkIds: [],
          mock,
        },
      },
    });
    return {
      text: buildNotFoundText(mock),
      mock,
      mockLabel: mock ? GEMINI_MOCK_LABEL : null,
      sources: [],
      citations: [],
      chunkIds: [],
    };
  }

  const contextChunks = hits.map((hit) => ({
    chunkId: hit.chunkId,
    title: `${hit.sourceLabel}: ${hit.title}`,
    href: hit.href,
    content: hit.content,
  }));

  // System prompt obsahuje pouze instrukce; kontext RAG se posílá jen jednou v uživatelské zprávě (#8).
  const result = await adapter.chat({
    system: RAG_SYSTEM_PROMPT,
    messages: [...(input.history ?? []), { role: "user", content: message }],
    contextChunks,
  });

  const isNotFound = result.notFound === true || looksLikeNotFoundAnswer(result.text);
  let citedHits: RagSearchHit[];
  if (isNotFound) {
    citedHits = [];
  } else if (Array.isArray(result.usedChunkIds)) {
    const validIds = new Set(result.usedChunkIds);
    citedHits = hits.filter((hit) => validIds.has(hit.chunkId));
  } else {
    citedHits = hits;
  }

  const sources = uniqueSources(citedHits);
  const text = appendSources(result.text, sources);

  await prisma.auditLog.create({
    data: {
      actorId: input.user.id,
      action: "RAG_CHAT_QUERY",
      entityType: "DocumentChunk",
      payload: {
        queryLength: message.length,
        chunkIds: citedHits.map((hit) => hit.chunkId),
        candidateChunkIds: hits.map((hit) => hit.chunkId),
        mock,
      },
    },
  });

  return {
    text,
    mock,
    mockLabel: mock ? GEMINI_MOCK_LABEL : null,
    sources,
    citations: sources,
    chunkIds: citedHits.map((hit) => hit.chunkId),
  };
}

export { GeminiConfigError };
