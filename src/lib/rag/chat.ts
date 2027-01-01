import { prisma } from "@/lib/db";
import { isModuleEnabled } from "@/lib/modules";
import type { CurrentUser } from "@/lib/current-user";
import {
  GEMINI_MOCK_LABEL,
  GeminiConfigError,
  getGeminiAdapter,
  getGeminiMode,
} from "@/lib/adapters/gemini";
import { getChatbotSettings } from "@/lib/chatbot-settings";
import {
  RAG_MAX_HISTORY_MESSAGES,
  RAG_MAX_HISTORY_MESSAGE_CHARS,
  RAG_MAX_HISTORY_TOTAL_CHARS,
  RAG_MAX_QUERY_CHARS,
} from "@/lib/rag/limits";
import { buildRagSystemInstruction } from "@/lib/rag/prompt";
import {
  assertNoHardBlockedPii,
  ChatPiiBlockedError,
  createPiiSession,
} from "@/lib/rag/pii-filter";
import {
  buildContextualSearchQuery,
  searchRagChunks,
  searchRagChunksByContactLiteral,
  type RagSearchHit,
} from "@/lib/rag/search";
import {
  createDirectoryToolSession,
  extractContactIdentifiers,
  tryFastContactLookup,
} from "@/lib/rag/directory-lookup";
import { consumeChatRateLimit } from "@/lib/rag/rate-limit";
import { isSafeChatCitationUrl } from "@/lib/safe-url";
import { pragueTodayIsoDate } from "@/lib/prague-time";
import type { GeminiContextChunk } from "@/lib/adapters/gemini";

export type ChatHistoryMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatSource = {
  title: string;
  href: string;
  kind: "article" | "document" | "page" | "people";
  sourceLabel: "Aktualita" | "Dokument" | "Stránka" | "Lidé";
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
  /tuto informaci jsem v (?:dostupn[ýy]ch|dodan[ýy]ch)(?: firemn[íi]ch)? podkladech nena[šs]el/i,
];

export function looksLikeNotFoundAnswer(text: string): boolean {
  const normalized = text.replace(/\s+/g, " ").trim();
  return NOT_FOUND_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * Odstraní připojený blok „Zdroje:“ z konce dřívější odpovědi asistenta,
 * aby se při navazujících dotazech neopakoval v historii zpráv.
 */
export function stripTrailingSourcesBlock(text: string): string {
  return text.replace(/\n{2,}Zdroje:\n(?:- \[[^\]]+\] [^\n]+\n?)+$/u, "").trim();
}

export function normalizeChatHistory(
  rawHistory?: ReadonlyArray<ChatHistoryMessage>,
): ChatHistoryMessage[] {
  if (!rawHistory || rawHistory.length === 0) {
    return [];
  }

  const trimmed = rawHistory
    .slice(-RAG_MAX_HISTORY_MESSAGES)
    .map((item): ChatHistoryMessage => {
      const cleaned =
        item.role === "assistant"
          ? stripTrailingSourcesBlock(item.content)
          : item.content.trim();
      const clipped =
        cleaned.length > RAG_MAX_HISTORY_MESSAGE_CHARS
          ? cleaned.slice(0, RAG_MAX_HISTORY_MESSAGE_CHARS).trimEnd()
          : cleaned;
      return { role: item.role, content: clipped };
    })
    .filter((item) => item.content.length > 0);

  // Odřízni případné úvodní zprávy asistenta bez předchozího dotazu uživatele.
  while (trimmed.length > 0 && trimmed[0]?.role === "assistant") {
    trimmed.shift();
  }

  // Omez celkovou délku historie tak, aby zůstaly nejnovější zprávy.
  const kept: ChatHistoryMessage[] = [];
  let totalChars = 0;
  for (let index = trimmed.length - 1; index >= 0; index -= 1) {
    const item = trimmed[index]!;
    if (totalChars + item.content.length > RAG_MAX_HISTORY_TOTAL_CHARS && kept.length > 0) {
      break;
    }
    totalChars += item.content.length;
    kept.unshift(item);
  }
  while (kept.length > 0 && kept[0]?.role === "assistant") {
    kept.shift();
  }
  return kept;
}

export function sortAndDeduplicateSources(
  hits: ReadonlyArray<RagSearchHit>,
  usedChunkOrder?: ReadonlyArray<string>,
): ChatSource[] {
  const usedOrderIndex = new Map<string, number>();
  if (usedChunkOrder) {
    usedChunkOrder.forEach((chunkId, idx) => {
      if (!usedOrderIndex.has(chunkId)) {
        usedOrderIndex.set(chunkId, idx);
      }
    });
  }

  const sorted = [...hits].sort((left, right) => {
    const scoreDiff = right.rankScore - left.rankScore;
    if (Math.abs(scoreDiff) > 1e-6) {
      return scoreDiff;
    }
    const simDiff = right.similarity - left.similarity;
    if (Math.abs(simDiff) > 1e-6) {
      return simDiff;
    }
    const leftUsed = usedOrderIndex.get(left.chunkId) ?? Number.MAX_SAFE_INTEGER;
    const rightUsed = usedOrderIndex.get(right.chunkId) ?? Number.MAX_SAFE_INTEGER;
    if (leftUsed !== rightUsed) {
      return leftUsed - rightUsed;
    }
    return left.chunkIndex - right.chunkIndex;
  });

  const seenHrefs = new Set<string>();
  const seenTitles = new Set<string>();
  const sources: ChatSource[] = [];

  for (const hit of sorted) {
    if (!isSafeChatCitationUrl(hit.href)) {
      continue;
    }
    const normalizedHref = hit.href.trim();
    const normalizedTitle = hit.title.trim().toLocaleLowerCase("cs-CZ");
    if (seenHrefs.has(normalizedHref) || seenTitles.has(normalizedTitle)) {
      continue;
    }
    seenHrefs.add(normalizedHref);
    seenTitles.add(normalizedTitle);
    sources.push({
      title: hit.title,
      href: normalizedHref,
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

function formatPragueIsoDateOrNull(value: Date | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return pragueTodayIsoDate(parsed);
}

export function buildContextChunksForLlm(
  hits: ReadonlyArray<RagSearchHit>,
  mask: (value: string) => string = (value) => value,
): GeminiContextChunk[] {
  return hits.map((hit) => ({
    chunkId: hit.chunkId,
    title: mask(hit.title),
    href: hit.href,
    content: mask(hit.content),
    sourceLabel: hit.sourceLabel,
    entityType: hit.entityType,
    updatedAtIso: formatPragueIsoDateOrNull(hit.updatedAt),
    publishedAtIso: formatPragueIsoDateOrNull(hit.publishedAt),
    fileName: hit.fileName ? mask(hit.fileName) : null,
  }));
}

function buildNotFoundText(mock: boolean): string {
  const body = "V dostupných firemních podkladech jsem tuto informaci nenašel.";
  return mock ? `${GEMINI_MOCK_LABEL}\n\n${body}` : body;
}

export async function answerChat(input: {
  user: CurrentUser;
  message: string;
  history?: ChatHistoryMessage[];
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
    throw new ChatValidationError("Zadej prosím dotaz.");
  }
  if (message.length > RAG_MAX_QUERY_CHARS) {
    throw new ChatValidationError("Dotaz je příliš dlouhý.");
  }

  const normalizedHistory = normalizeChatHistory(input.history);

  // 1. Tvrdá blokace PII před jakýmkoliv voláním RAG embeddingu nebo LLM (RČ, platební karty, hesla/API klíče).
  assertNoHardBlockedPii([message, ...normalizedHistory.map((item) => item.content)]);

  const mock = getGeminiMode() === "mock";

  // 1b. Rychlá lokální zkratka výhradně pro čisté reverzní vyhledání telefonu / e-mailu — bez volání Gemini API.
  const directoryHit = await tryFastContactLookup(message);
  if (directoryHit) {
    const safeSources = directoryHit.sources.filter((source) => isSafeChatCitationUrl(source.href));
    const text = appendSources(directoryHit.text, safeSources);
    await prisma.auditLog.create({
      data: {
        actorId: input.user.id,
        action: "RAG_CHAT_QUERY",
        entityType: "DocumentChunk",
        payload: {
          queryLength: message.length,
          historyLength: normalizedHistory.length,
          source: "directory_fast_contact_lookup",
          matchedUserCount: directoryHit.matchedUserIds.length,
          chunkIds: [],
          mock,
        },
      },
    });
    return {
      text,
      mock,
      mockLabel: null,
      sources: safeSources,
      citations: safeSources,
      chunkIds: [],
    };
  }

  // 2. Per-request reverzibilní pseudonymizace (žije jen v RAM po dobu tohoto požadavku).
  const piiSession = createPiiSession();
  const maskedMessage = piiSession.mask(message);
  const maskedHistory = normalizedHistory.map((item) => ({
    role: item.role,
    content: piiSession.mask(item.content),
  }));

  const adapter = getGeminiAdapter();

  // 3. Kontextové vyhledání RAG chunků s ABAC pre-filtrem vždy znovu z aktuálního uživatele
  //    a ověření modulu Lidé pro read-only nástroje adresáře.
  const rawContacts = extractContactIdentifiers(message);
  const searchQuery = buildContextualSearchQuery(maskedMessage, maskedHistory);
  const [peopleEnabled, literalContactHits, semanticHits] = await Promise.all([
    isModuleEnabled("people"),
    rawContacts.phones.length > 0 || rawContacts.emails.length > 0
      ? searchRagChunksByContactLiteral({
          user: input.user,
          phones: rawContacts.phones,
          emails: rawContacts.emails,
          tagSlugs: input.tagSlugs,
        })
      : Promise.resolve([]),
    searchRagChunks({
      user: input.user,
      query: searchQuery,
      tagSlugs: input.tagSlugs,
    }),
  ]);
  const seenHitIds = new Set<string>();
  const hits: RagSearchHit[] = [];
  for (const hit of [...literalContactHits, ...semanticHits]) {
    if (!seenHitIds.has(hit.chunkId)) {
      seenHitIds.add(hit.chunkId);
      hits.push(hit);
    }
  }

  // Pokud žádný chunk neprošel prahem relevance a ani modul Lidé (nástroje) není zapnutý, vůbec nevoláme LLM.
  if (hits.length === 0 && !peopleEnabled) {
    await prisma.auditLog.create({
      data: {
        actorId: input.user.id,
        action: "RAG_CHAT_QUERY",
        entityType: "DocumentChunk",
        payload: {
          queryLength: message.length,
          historyLength: normalizedHistory.length,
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

  const directorySession = peopleEnabled ? createDirectoryToolSession() : null;

  // 4. Pseudonymizuj také text podkladů před odesláním do Gemini API a doplň typ + datum v Europe/Prague.
  const contextChunks = buildContextChunksForLlm(hits, (value) => piiSession.mask(value));

  const chatbotSettings = await getChatbotSettings();
  const systemInstruction = buildRagSystemInstruction(chatbotSettings.instructions);

  // System prompt obsahuje pouze neměnné jádro + <company_instructions>; kontext RAG se posílá jen jednou v uživatelské zprávě (#8).
  const result = await adapter.chat({
    system: systemInstruction,
    messages: [...maskedHistory, { role: "user", content: maskedMessage }],
    contextChunks,
    tools: directorySession?.toolHandler,
  });

  // 5. Zpětné dosazení pseudonymizovaných hodnot (PII filtr + tokeny [EMAIL_USER_N]/[PHONE_USER_N] z RAM) do odpovědi.
  const restoredDirectoryText = directorySession ? directorySession.restoreTokens(result.text) : result.text;
  const unmaskedText = piiSession.unmask(restoredDirectoryText);

  const usedTools = result.usedTools ?? directorySession?.getUsedTools() ?? [];
  const isNotFound = result.notFound === true || looksLikeNotFoundAnswer(unmaskedText);
  let citedHits: RagSearchHit[];
  if (isNotFound) {
    citedHits = [];
  } else if (Array.isArray(result.usedChunkIds)) {
    const validIds = new Set(result.usedChunkIds);
    citedHits = hits.filter((hit) => validIds.has(hit.chunkId));
  } else {
    citedHits = hits;
  }

  const ragSources = sortAndDeduplicateSources(citedHits, result.usedChunkIds);
  const directorySources =
    !isNotFound && directorySession && usedTools.length > 0
      ? directorySession.getCitations().filter((source) => isSafeChatCitationUrl(source.href))
      : [];

  const seenSourceHrefs = new Set<string>();
  const sources: ChatSource[] = [];
  for (const source of [...directorySources, ...ragSources]) {
    if (!seenSourceHrefs.has(source.href)) {
      seenSourceHrefs.add(source.href);
      sources.push(source);
    }
  }
  const text = appendSources(unmaskedText, sources);

  await prisma.auditLog.create({
    data: {
      actorId: input.user.id,
      action: "RAG_CHAT_QUERY",
      entityType: "DocumentChunk",
      payload: {
        queryLength: message.length,
        historyLength: normalizedHistory.length,
        chunkIds: citedHits.map((hit) => hit.chunkId),
        candidateChunkIds: hits.map((hit) => hit.chunkId),
        usedTools,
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

export { ChatPiiBlockedError, GeminiConfigError };
