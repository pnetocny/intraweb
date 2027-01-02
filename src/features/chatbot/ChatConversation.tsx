"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bot,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  RotateCcw,
  Tag,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { Badge } from "@/components/ui/badge";
import { ChatMessageContent } from "@/features/chatbot/chat-markdown";
import { isSafeChatCitationUrl } from "@/lib/safe-url";

const CLIENT_MAX_HISTORY_MESSAGES = 8;
const MAX_PERSISTED_MESSAGES = 30;
const CHAT_SYNC_EVENT = "intraweb-chat-state-sync";

type ChatSource = {
  title: string;
  href: string;
  kind: "article" | "document" | "page" | "people";
  sourceLabel?: "Aktualita" | "Dokument" | "Stránka" | "Lidé";
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  sources?: ChatSource[];
  mockLabel?: string | null;
};

type PersistedChatState = {
  userId: string;
  messages: ChatMessage[];
  selectedTags: string[];
  draft: string;
};

const EMPTY_CHAT_STATE: PersistedChatState = {
  userId: "",
  messages: [],
  selectedTags: [],
  draft: "",
};

const snapshotCache = new Map<string, { raw: string | null; state: PersistedChatState }>();
const memoryFallbackStore = new Map<string, PersistedChatState>();

function chatStorageKey(userId: string): string {
  return `intraweb-chat-state:${userId}`;
}

function isValidSource(value: unknown): value is ChatSource {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.title === "string" &&
    typeof obj.href === "string" &&
    isSafeChatCitationUrl(obj.href) &&
    (obj.kind === "article" || obj.kind === "document" || obj.kind === "page" || obj.kind === "people")
  );
}

function parsePersistedState(userId: string, raw: string | null): PersistedChatState {
  if (!raw) {
    return EMPTY_CHAT_STATE;
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || parsed.userId !== userId) {
      return EMPTY_CHAT_STATE;
    }
    const rawMessages = Array.isArray(parsed.messages) ? parsed.messages : [];
    const messages: ChatMessage[] = [];
    for (const item of rawMessages.slice(-MAX_PERSISTED_MESSAGES)) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        continue;
      }
      const msg = item as Record<string, unknown>;
      if ((msg.role === "user" || msg.role === "assistant") && typeof msg.content === "string") {
        const sources = Array.isArray(msg.sources) ? msg.sources.filter(isValidSource) : undefined;
        messages.push({
          role: msg.role,
          content: msg.content,
          ...(sources && sources.length > 0 ? { sources } : {}),
          ...(typeof msg.mockLabel === "string" || msg.mockLabel === null ? { mockLabel: msg.mockLabel } : {}),
        });
      }
    }
    const selectedTags = Array.isArray(parsed.selectedTags)
      ? parsed.selectedTags.filter((slug): slug is string => typeof slug === "string" && slug.length > 0)
      : [];
    const draft = typeof parsed.draft === "string" ? parsed.draft : "";
    return { userId, messages, selectedTags, draft };
  } catch {
    return EMPTY_CHAT_STATE;
  }
}

function getChatSnapshot(userId: string): PersistedChatState {
  if (typeof window === "undefined" || !userId) {
    return EMPTY_CHAT_STATE;
  }
  const key = chatStorageKey(userId);
  try {
    const raw = window.sessionStorage.getItem(key);
    const cached = snapshotCache.get(key);
    if (cached && cached.raw === raw) {
      return cached.state;
    }
    const state = parsePersistedState(userId, raw);
    snapshotCache.set(key, { raw, state });
    return state;
  } catch {
    return memoryFallbackStore.get(key) ?? EMPTY_CHAT_STATE;
  }
}

function writeChatSnapshot(userId: string, next: Omit<PersistedChatState, "userId">): void {
  if (typeof window === "undefined" || !userId) {
    return;
  }
  const key = chatStorageKey(userId);
  const isEmpty = next.messages.length === 0 && next.selectedTags.length === 0 && next.draft === "";
  const fullState: PersistedChatState = isEmpty
    ? EMPTY_CHAT_STATE
    : {
        userId,
        messages: next.messages.slice(-MAX_PERSISTED_MESSAGES),
        selectedTags: next.selectedTags,
        draft: next.draft,
      };

  try {
    if (isEmpty) {
      window.sessionStorage.removeItem(key);
      snapshotCache.set(key, { raw: null, state: EMPTY_CHAT_STATE });
    } else {
      const raw = JSON.stringify(fullState);
      window.sessionStorage.setItem(key, raw);
      snapshotCache.set(key, { raw, state: fullState });
    }
  } catch {
    if (isEmpty) {
      memoryFallbackStore.delete(key);
    } else {
      memoryFallbackStore.set(key, fullState);
    }
  }

  window.dispatchEvent(new CustomEvent(CHAT_SYNC_EVENT, { detail: { userId } }));
}

function updateChatSnapshot(
  userId: string,
  updater: (current: PersistedChatState) => Omit<PersistedChatState, "userId">,
): void {
  const current = getChatSnapshot(userId);
  writeChatSnapshot(userId, updater(current));
}

function subscribeChatSnapshot(userId: string, onChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const key = chatStorageKey(userId);
  const handleCustom = (event: Event) => {
    const detail = (event as CustomEvent<{ userId?: string }>).detail;
    if (!detail || detail.userId === userId) {
      onChange();
    }
  };
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === key) {
      snapshotCache.delete(key);
      onChange();
    }
  };
  window.addEventListener(CHAT_SYNC_EVENT, handleCustom);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(CHAT_SYNC_EVENT, handleCustom);
    window.removeEventListener("storage", handleStorage);
  };
}

function labelForSource(source: ChatSource): string {
  if (source.sourceLabel) {
    return source.sourceLabel;
  }
  if (source.kind === "people") {
    return "Lidé";
  }
  if (source.kind === "page") {
    return "Stránka";
  }
  if (source.kind === "article") {
    return "Aktualita";
  }
  return "Dokument";
}

function stripTrailingSourcesText(text: string): string {
  return text.replace(/\n{2,}Zdroje:\n(?:- \[[^\]]+\] [^\n]+\n?)+$/u, "").trim();
}

function buildDocumentDownloadUrl(href: string): string {
  if (href.includes("disposition=")) {
    return href;
  }
  return `${href}${href.includes("?") ? "&" : "?"}disposition=attachment`;
}

export function ChatConversation({
  compact = false,
  userId,
  onNavigateFullPage,
}: {
  compact?: boolean;
  userId: string;
  onNavigateFullPage?: () => void;
}) {
  const tagsPanelId = useId();
  const subscribe = useCallback(
    (onChange: () => void) => subscribeChatSnapshot(userId, onChange),
    [userId],
  );
  const getSnapshot = useCallback(() => getChatSnapshot(userId), [userId]);
  const chatState = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_CHAT_STATE);

  const { messages, selectedTags, draft } = chatState;

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);
  const [availableTags, setAvailableTags] = useState<Array<{ slug: string; name: string }>>([]);
  const [tagsExpanded, setTagsExpanded] = useState(false);
  const conversationEpochRef = useRef(0);

  useEffect(() => {
    void fetch("/api/v1/tags", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { data?: Array<{ slug: string; name: string }> }) => setAvailableTags(body.data ?? []))
      .catch(() => setAvailableTags([]));
  }, []);

  function startNewChat() {
    conversationEpochRef.current += 1;
    writeChatSnapshot(userId, { messages: [], selectedTags: [], draft: "" });
    setError(null);
    setPending(false);
    setTagsExpanded(false);
  }

  async function send() {
    const message = draft.trim();
    if (!message || pending) {
      return;
    }
    const epoch = conversationEpochRef.current;
    const historyToSend = messages.slice(-CLIENT_MAX_HISTORY_MESSAGES).map((item) => ({
      role: item.role,
      content: item.role === "assistant" ? stripTrailingSourcesText(item.content) : item.content,
    }));
    const activeTags = [...selectedTags];

    setPending(true);
    setError(null);
    updateChatSnapshot(userId, (current) => ({
      messages: [...current.messages, { role: "user", content: message }],
      selectedTags: current.selectedTags,
      draft: "",
    }));

    try {
      const response = await fetch("/api/v1/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          history: historyToSend,
          tagSlugs: activeTags,
        }),
      });
      if (conversationEpochRef.current !== epoch) {
        return;
      }

      const payload = (await response.json()) as {
        data?: { text: string; sources?: ChatSource[]; citations?: ChatSource[]; mockLabel: string | null };
        error?: { message: string; requestId: string };
      };
      if (!response.ok || !payload.data) {
        // Neukládej odmítnutou zprávu (např. blokovanou PII filtrem) do historie a vrať ji do pole pro úpravu.
        updateChatSnapshot(userId, (current) => ({
          messages: current.messages.slice(0, -1),
          selectedTags: current.selectedTags,
          draft: current.draft.length === 0 ? message : current.draft,
        }));
        setError({
          message: payload.error?.message ?? "Odpověď asistenta se nepodařilo načíst.",
          requestId: payload.error?.requestId,
        });
        return;
      }

      const rawSources = payload.data.citations ?? payload.data.sources ?? [];
      const verifiedSources = rawSources.filter((source) => isSafeChatCitationUrl(source.href));

      updateChatSnapshot(userId, (current) => ({
        messages: [
          ...current.messages,
          {
            role: "assistant",
            content: payload.data?.text ?? "",
            sources: verifiedSources,
            mockLabel: payload.data?.mockLabel ?? null,
          },
        ],
        selectedTags: current.selectedTags,
        draft: current.draft,
      }));
    } catch {
      if (conversationEpochRef.current !== epoch) {
        return;
      }
      updateChatSnapshot(userId, (current) => ({
        messages: current.messages.slice(0, -1),
        selectedTags: current.selectedTags,
        draft: current.draft.length === 0 ? message : current.draft,
      }));
      setError({ message: "Spojení s asistentem selhalo. Zkus to prosím znovu." });
    } finally {
      if (conversationEpochRef.current === epoch) {
        setPending(false);
      }
    }
  }

  const hasConversation = messages.length > 0 || error !== null;
  const tagNameBySlug = new Map(availableTags.map((tag) => [tag.slug, tag.name]));

  return (
    <div className={compact ? "flex h-full flex-col gap-3" : "flex flex-col gap-3"}>
      {hasConversation ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[length:12px] text-[var(--text-muted)]">
            Asistent si pamatuje kontext tohoto chatu.
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={startNewChat}
            className="h-7 gap-1.5 px-2 text-[length:12px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            Nový chat
          </Button>
        </div>
      ) : null}

      {messages.length === 0 && !pending && !error ? (
        <p className="flex items-center gap-2 text-[length:14px] leading-5 text-[var(--text-muted)]">
          <Bot className="size-4 shrink-0 text-[var(--brand-primary)]" aria-hidden />
          <span>Zeptej se na cokoli z firemního intranetu.</span>
        </p>
      ) : null}

      {messages.length > 0 || pending || error ? (
        <div
          className={
            compact
              ? "flex flex-1 flex-col gap-3 overflow-y-auto"
              : "flex max-h-[55vh] flex-col gap-3 overflow-y-auto pr-1"
          }
        >
          {messages.map((message, index) => {
            const safeSources = (message.sources ?? []).filter((source) =>
              isSafeChatCitationUrl(source.href),
            );
            const displayContent =
              message.role === "assistant" && safeSources.length > 0
                ? stripTrailingSourcesText(message.content)
                : message.content;

            return (
              <article
                key={`${message.role}-${index}`}
                className={
                  message.role === "user"
                    ? "ml-8 rounded-[var(--radius)] bg-[var(--surface-muted)] px-3 py-2"
                    : "mr-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5"
                }
              >
                {message.mockLabel ? (
                  <Badge variant="outline" className="mb-2 border-[var(--status-warning)] text-[var(--status-warning)]">
                    {message.mockLabel}
                  </Badge>
                ) : null}
                {message.role === "assistant" ? (
                  <ChatMessageContent text={displayContent} />
                ) : (
                  <p className="whitespace-pre-wrap text-[length:14px] leading-5 text-[var(--text-primary)]">
                    {displayContent}
                  </p>
                )}

                {message.role === "assistant" && safeSources.length > 0 ? (
                  <section
                    aria-label="Zdroje"
                    className="mt-3 border-t border-[var(--border)] pt-2.5"
                  >
                    <p className="mb-1.5 text-[length:12px] font-semibold text-[var(--text-muted)]">
                      Zdroje
                    </p>
                    <ol className="flex flex-col gap-1.5">
                      {safeSources.map((source) => {
                        const isDocumentDownload =
                          source.kind === "document" && source.href.startsWith("/api/v1/documents/");
                        return (
                          <li
                            key={`${source.kind}-${source.href}`}
                            className="flex flex-wrap items-center gap-2 text-[length:13px]"
                          >
                            <Badge variant="secondary" className="shrink-0 text-[length:11px]">
                              {labelForSource(source)}
                            </Badge>
                            {source.kind === "article" || source.kind === "page" || source.kind === "people" ? (
                              <Link
                                href={source.href}
                                data-analytics-type="CHAT_CITATION"
                                data-analytics-label={source.title}
                                className="inline-flex min-w-0 items-center gap-1 font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
                              >
                                <span className="truncate">{source.title}</span>
                                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
                              </Link>
                            ) : (
                              <div className="flex min-w-0 flex-wrap items-center gap-2">
                                <a
                                  href={source.href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-analytics-type="CHAT_CITATION"
                                  data-analytics-label={source.title}
                                  className="inline-flex min-w-0 items-center gap-1 font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
                                >
                                  <span className="truncate">{source.title}</span>
                                  <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                                </a>
                                {isDocumentDownload ? (
                                  <a
                                    href={buildDocumentDownloadUrl(source.href)}
                                    data-analytics-type="CHAT_CITATION"
                                    data-analytics-label={`Stáhnout: ${source.title}`}
                                    className="inline-flex items-center gap-1 text-[length:12px] text-[var(--text-muted)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline"
                                    aria-label={`Stáhnout ${source.title}`}
                                  >
                                    <Download className="size-3" aria-hidden />
                                    Stáhnout
                                  </a>
                                ) : null}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                ) : null}
              </article>
            );
          })}
          {pending ? <LoadingState label="Hledám v oprávněných podkladech…" /> : null}
          {error ? <ErrorState message={error.message} requestId={error.requestId} onRetry={() => setError(null)} /> : null}
        </div>
      ) : compact ? (
        <div className="flex-1" />
      ) : null}

      {availableTags.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={tagsExpanded}
              aria-controls={tagsPanelId}
              onClick={() => setTagsExpanded((current) => !current)}
              className="h-8 gap-1.5 text-[length:13px]"
            >
              <Tag className="size-3.5 shrink-0" aria-hidden />
              <span>
                {selectedTags.length > 0
                  ? `Štítky (${selectedTags.length})`
                  : "Filtrovat podle štítků"}
              </span>
              {tagsExpanded ? (
                <ChevronUp className="size-3.5 shrink-0" aria-hidden />
              ) : (
                <ChevronDown className="size-3.5 shrink-0" aria-hidden />
              )}
            </Button>

            {selectedTags.length > 0 && !tagsExpanded ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedTags.map((slug) => (
                  <Badge key={slug} variant="secondary" className="text-[length:11px]">
                    {tagNameBySlug.get(slug) ?? slug}
                  </Badge>
                ))}
              </div>
            ) : null}

            {selectedTags.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  updateChatSnapshot(userId, (current) => ({
                    messages: current.messages,
                    selectedTags: [],
                    draft: current.draft,
                  }))
                }
                className="h-7 gap-1 px-2 text-[length:12px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="size-3" aria-hidden />
                Zrušit filtr
              </Button>
            ) : null}
          </div>

          {tagsExpanded ? (
            <div
              id={tagsPanelId}
              className="flex flex-wrap gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-2.5"
            >
              {availableTags.map((tag) => {
                const active = selectedTags.includes(tag.slug);
                return (
                  <Button
                    key={tag.slug}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    onClick={() =>
                      updateChatSnapshot(userId, (current) => ({
                        messages: current.messages,
                        selectedTags: current.selectedTags.includes(tag.slug)
                          ? current.selectedTags.filter((item) => item !== tag.slug)
                          : [...current.selectedTags, tag.slug],
                        draft: current.draft,
                      }))
                    }
                  >
                    {tag.name}
                  </Button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label
          className="text-[length:14px] font-semibold text-[var(--text-primary)]"
          htmlFor={compact ? "chat-compact" : "chat-full"}
        >
          Dotaz
        </label>
        <Textarea
          id={compact ? "chat-compact" : "chat-full"}
          value={draft}
          onChange={(event) => {
            const nextDraft = event.target.value;
            updateChatSnapshot(userId, (current) => ({
              messages: current.messages,
              selectedTags: current.selectedTags,
              draft: nextDraft,
            }));
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }}
          placeholder="Napiš otázku k aktualitám, dokumentům, stránkám nebo kolegům…"
          rows={3}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {compact ? (
            <div className="flex flex-col gap-0.5">
              <Link
                href="/asistent"
                onClick={() => {
                  writeChatSnapshot(userId, { messages, selectedTags, draft });
                  onNavigateFullPage?.();
                }}
                className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
              >
                Otevřít celou stránku
              </Link>
              <span className="text-[length:11px] text-[var(--text-muted)]">Enter odešle · Shift+Enter nový řádek</span>
            </div>
          ) : (
            <span className="text-[length:12px] text-[var(--text-muted)]">
              Enter odešle zprávu · Shift+Enter vloží nový řádek
            </span>
          )}
          <Button type="submit" disabled={pending || draft.trim().length === 0}>
            Odeslat
          </Button>
        </div>
      </form>
    </div>
  );
}
