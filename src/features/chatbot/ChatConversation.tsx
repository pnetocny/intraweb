"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { Badge } from "@/components/ui/badge";

type ChatSource = {
  title: string;
  href: string;
  kind: "article" | "document" | "page";
  sourceLabel?: "Aktualita" | "Dokument" | "Stránka";
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  sources?: ChatSource[];
  mockLabel?: string | null;
};

function labelForSource(source: ChatSource): string {
  if (source.sourceLabel) {
    return source.sourceLabel;
  }
  if (source.kind === "page") {
    return "Stránka";
  }
  if (source.kind === "article") {
    return "Aktualita";
  }
  return "Dokument";
}

export function ChatConversation({ compact = false }: { compact?: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);
  const [availableTags, setAvailableTags] = useState<Array<{ slug: string; name: string }>>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  useEffect(() => {
    void fetch("/api/v1/tags", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { data?: Array<{ slug: string; name: string }> }) => setAvailableTags(body.data ?? []))
      .catch(() => setAvailableTags([]));
  }, []);

  async function send() {
    const message = draft.trim();
    if (!message || pending) {
      return;
    }
    setPending(true);
    setError(null);
    setDraft("");
    setMessages((current) => [...current, { role: "user", content: message }]);
    try {
      const response = await fetch("/api/v1/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          history: messages.map((item) => ({ role: item.role, content: item.content })),
          tagSlugs: selectedTags,
        }),
      });
      const payload = (await response.json()) as {
        data?: { text: string; sources?: ChatSource[]; citations?: ChatSource[]; mockLabel: string | null };
        error?: { message: string; requestId: string };
      };
      if (!response.ok || !payload.data) {
        setError({
          message: payload.error?.message ?? "Odpověď asistenta se nepodařilo načíst.",
          requestId: payload.error?.requestId,
        });
        return;
      }
      const verifiedSources = payload.data.citations ?? payload.data.sources ?? [];
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: payload.data?.text ?? "",
          sources: verifiedSources,
          mockLabel: payload.data?.mockLabel ?? null,
        },
      ]);
    } catch {
      setError({ message: "Spojení s asistentem selhalo. Zkuste to znovu." });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={compact ? "flex h-full flex-col gap-3" : "flex min-h-[60vh] flex-col gap-4"}>
      {messages.length === 0 && !pending && !error ? (
        <EmptyState
          icon={Bot}
          title="Zeptejte se na firemní obsah"
          description="Asistent odpovídá z publikovaných aktualit, dokumentů a statických stránek, které smíte vidět."
        />
      ) : null}

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto">
        {messages.map((message, index) => (
          <article
            key={`${message.role}-${index}`}
            className={
              message.role === "user"
                ? "ml-8 rounded-[var(--radius)] bg-[var(--surface-muted)] px-3 py-2"
                : "mr-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2"
            }
          >
            {message.mockLabel ? (
              <Badge variant="outline" className="mb-2 border-[var(--status-warning)] text-[var(--status-warning)]">
                {message.mockLabel}
              </Badge>
            ) : null}
            <p className="whitespace-pre-wrap text-[length:14px] leading-5 text-[var(--text-primary)]">{message.content}</p>
            {message.sources && message.sources.length > 0 ? (
              <ul className="mt-2 flex flex-col gap-1">
                {message.sources.map((source) => (
                  <li key={source.href} className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="text-[length:11px]">
                      {labelForSource(source)}
                    </Badge>
                    {source.kind === "article" || source.kind === "page" ? (
                      <Link
                        href={source.href}
                        className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
                      >
                        {source.title}
                      </Link>
                    ) : (
                      <a
                        href={source.href}
                        className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
                      >
                        {source.title}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </article>
        ))}
        {pending ? <LoadingState label="Hledám v oprávněných podkladech…" /> : null}
        {error ? <ErrorState message={error.message} requestId={error.requestId} onRetry={() => setError(null)} /> : null}
      </div>

      {availableTags.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">Omezit hledání na štítky</p>
          <div className="flex flex-wrap gap-2">
            {availableTags.map((tag) => {
              const active = selectedTags.includes(tag.slug);
              return (
                <Button
                  key={tag.slug}
                  type="button"
                  size="sm"
                  variant={active ? "default" : "outline"}
                  onClick={() =>
                    setSelectedTags((current) =>
                      current.includes(tag.slug) ? current.filter((item) => item !== tag.slug) : [...current, tag.slug],
                    )
                  }
                >
                  {tag.name}
                </Button>
              );
            })}
          </div>
        </div>
      ) : null}

      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label className="text-[length:14px] font-semibold text-[var(--text-primary)]" htmlFor={compact ? "chat-compact" : "chat-full"}>
          Dotaz
        </label>
        <Textarea
          id={compact ? "chat-compact" : "chat-full"}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }}
          placeholder="Napište otázku k aktualitám, dokumentům nebo stránkám…"
          rows={compact ? 3 : 4}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {compact ? (
            <div className="flex flex-col gap-0.5">
              <Link href="/asistent" className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
                Otevřít celou stránku
              </Link>
              <span className="text-[length:11px] text-[var(--text-muted)]">Enter odešle · Shift+Enter nový řádek</span>
            </div>
          ) : (
            <span className="text-[length:12px] text-[var(--text-muted)]">
              Enter odešle zprávu · Shift+Enter vloží nový řádek. Odpovědi vycházejí jen z obsahu ve vaší audience.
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
