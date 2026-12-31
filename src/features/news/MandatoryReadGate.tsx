"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import { ArticleVideoPlayer } from "@/features/news/ArticleVideoPlayer";
import {
  canSnoozeMandatoryModal,
  DEFAULT_MANDATORY_COUNTDOWN_SECONDS,
  remainingSnoozeGuardSeconds,
  shouldOpenMandatoryModal,
  snoozeStorageKey,
} from "@/lib/mandatory-snooze";
import {
  MANDATORY_OPEN_EVENT,
  pendingMandatoryBannerAction,
  pendingMandatoryBannerLabel,
  type MandatoryOpenDetail,
} from "@/lib/mandatory-open";

export type PendingMandatoryArticle = {
  id: string;
  title: string;
  perex: string;
  body: unknown;
  version: number;
  videoSrc?: string | null;
  videoPosterSrc?: string | null;
  videoDurationSeconds?: number | null;
};

const SNOOZE_EVENT = "intraweb-mandatory-snooze";

function subscribeSnooze(onStoreChange: () => void): () => void {
  window.addEventListener(SNOOZE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(SNOOZE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function readSnoozedAt(userId: string, article: PendingMandatoryArticle): number | null {
  try {
    const raw = localStorage.getItem(snoozeStorageKey(userId, article.id, article.version));
    if (!raw) {
      return null;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function snoozeSnapshotFor(userId: string, articles: PendingMandatoryArticle[]): string {
  return articles.map((article) => `${article.id}:${readSnoozedAt(userId, article) ?? ""}`).join("|");
}

function countdownIntroPhrase(seconds: number): string {
  if (seconds >= 2 && seconds <= 4) {
    return `První ${seconds} sekundy`;
  }
  return `Prvních ${seconds} sekund`;
}

export function MandatoryReadExperience({
  userId,
  reminderMinutes,
  countdownSeconds = DEFAULT_MANDATORY_COUNTDOWN_SECONDS,
  articles,
}: {
  userId: string;
  reminderMinutes: number;
  countdownSeconds?: number;
  articles: PendingMandatoryArticle[];
}) {
  const [forceOpen, setForceOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const snoozeSnapshot = useSyncExternalStore(
    subscribeSnooze,
    () => snoozeSnapshotFor(userId, articles),
    () => "",
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    function onOpen(event: Event) {
      const detail = (event as CustomEvent<MandatoryOpenDetail>).detail;
      if (!detail?.articleId) {
        return;
      }
      if (!articles.some((article) => article.id === detail.articleId)) {
        return;
      }
      setSelectedId(detail.articleId);
      setForceOpen(true);
    }
    window.addEventListener(MANDATORY_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(MANDATORY_OPEN_EVENT, onOpen);
  }, [articles]);

  const firstUnsnoozed =
    articles.find((article) => {
      const snoozedAt = readSnoozedAt(userId, article);
      return shouldOpenMandatoryModal({
        snoozedAt,
        now,
        reminderMinutes,
        forceOpen: false,
      });
    }) ?? null;
  void snoozeSnapshot;

  const selected =
    (selectedId ? articles.find((article) => article.id === selectedId) : null) ?? firstUnsnoozed ?? articles[0] ?? null;

  if (!selected || articles.length === 0) {
    return null;
  }

  const selectedSnoozedAt = readSnoozedAt(userId, selected);
  const modalOpen = shouldOpenMandatoryModal({
    snoozedAt: selectedSnoozedAt,
    now,
    reminderMinutes,
    forceOpen,
  });
  const selectedIndex = Math.max(
    0,
    articles.findIndex((article) => article.id === selected.id),
  );

  function openQueue(articleId?: string) {
    setSelectedId(articleId ?? firstUnsnoozed?.id ?? articles[0]?.id ?? null);
    setForceOpen(true);
  }

  function moveSelection(offset: number) {
    if (articles.length === 0) {
      return;
    }
    const nextIndex = (selectedIndex + offset + articles.length) % articles.length;
    const next = articles[nextIndex];
    if (!next) {
      return;
    }
    setSelectedId(next.id);
    setForceOpen(true);
  }

  return (
    <>
      <div
        className="border-b border-[var(--status-warning)] bg-[var(--status-warning-bg)] px-4 py-2"
        role="status"
      >
        <div className="mx-auto flex max-w-[var(--content-max)] flex-wrap items-center justify-between gap-2">
          <p className="text-[length:14px] font-semibold leading-5 text-[var(--text-primary)]">
            {pendingMandatoryBannerLabel(articles.length, articles[0]?.title ?? selected.title)}
          </p>
          <Button type="button" size="sm" onClick={() => openQueue()}>
            {pendingMandatoryBannerAction(articles.length)}
          </Button>
        </div>
      </div>
      {modalOpen ? (
        <MandatoryReadGate
          key={`${selected.id}:${selected.version}`}
          userId={userId}
          article={selected}
          countdownSeconds={countdownSeconds}
          queueIndex={selectedIndex + 1}
          queueTotal={articles.length}
          queueItems={articles.map((article) => ({ id: article.id, title: article.title }))}
          onSelect={(articleId) => {
            setSelectedId(articleId);
            setForceOpen(true);
          }}
          onPrevious={() => moveSelection(-1)}
          onNext={() => moveSelection(1)}
          onSnooze={() => {
            setForceOpen(false);
            setNow(Date.now());
          }}
          onConfirmed={() => {
            const remaining = articles.filter((article) => article.id !== selected.id);
            setSelectedId(remaining[0]?.id ?? null);
            setForceOpen(remaining.length > 0);
            setNow(Date.now());
          }}
        />
      ) : null}
    </>
  );
}

export function MandatoryReadGate({
  userId,
  article,
  countdownSeconds = DEFAULT_MANDATORY_COUNTDOWN_SECONDS,
  queueIndex,
  queueTotal,
  queueItems,
  onSelect,
  onPrevious,
  onNext,
  onSnooze,
  onConfirmed,
}: {
  userId: string;
  article: PendingMandatoryArticle;
  countdownSeconds?: number;
  queueIndex: number;
  queueTotal: number;
  queueItems: Array<{ id: string; title: string }>;
  onSelect: (articleId: string) => void;
  onPrevious: () => void;
  onNext: () => void;
  onSnooze: () => void;
  onConfirmed: () => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openedAt] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsed(Date.now() - openedAt);
    }, 250);
    return () => window.clearInterval(timer);
  }, [openedAt]);

  const canSnooze = canSnoozeMandatoryModal(elapsed, countdownSeconds);
  const remaining = remainingSnoozeGuardSeconds(elapsed, countdownSeconds);

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/articles/${article.id}/read-receipt`, { method: "POST" });
      const body = (await response.json()) as { error?: { message: string } };
      if (!response.ok) {
        setError(body.error?.message ?? "Potvrzení se nepodařilo uložit.");
        return;
      }
      onConfirmed();
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  function snooze() {
    if (!canSnoozeMandatoryModal(Date.now() - openedAt, countdownSeconds)) {
      return;
    }
    try {
      localStorage.setItem(snoozeStorageKey(userId, article.id, article.version), String(Date.now()));
      window.dispatchEvent(new Event("intraweb-mandatory-snooze"));
    } catch {
      // Odložení bez úložiště jen zavře modal; banner zůstane.
    }
    onSnooze();
  }

  return (
    <Dialog
      open
      modal
      disablePointerDismissal
      onOpenChange={(open, details) => {
        if (!open) {
          details.cancel();
        }
      }}
    >
      <DialogContent showCloseButton={false} className="max-h-[90vh] overflow-y-auto sm:max-w-[var(--article-max)]">
        <DialogHeader>
          <DialogTitle>Povinné čtení</DialogTitle>
          <DialogDescription>
            Tuto zprávu musíte potvrdit. {countdownIntroPhrase(countdownSeconds)} okno nelze odložit. Klávesa Esc ani kliknutí mimo okno nezavřou.
          </DialogDescription>
        </DialogHeader>
        {queueTotal > 1 ? (
          <div className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
            <p className="text-[length:14px] font-semibold leading-5 text-[var(--text-primary)]">
              Povinná zpráva {queueIndex} z {queueTotal}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={onPrevious}>
                Předchozí
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={onNext}>
                Další
              </Button>
            </div>
            <label className="flex flex-col gap-1 text-[length:12px] leading-4 text-[var(--text-muted)]">
              Vybrat zprávu z fronty
              <select
                className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
                value={article.id}
                onChange={(event) => onSelect(event.target.value)}
              >
                {queueItems.map((item, index) => (
                  <option key={item.id} value={item.id}>
                    {index + 1}. {item.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}
        <h2 className="text-[length:22px] font-[650] leading-[30px] text-[var(--text-primary)]">{article.title}</h2>
        {article.videoSrc ? (
          <ArticleVideoPlayer
            src={article.videoSrc}
            posterSrc={article.videoPosterSrc ?? null}
            durationSeconds={article.videoDurationSeconds ?? null}
          />
        ) : null}
        {article.perex ? <p className="intraweb-perex">{article.perex}</p> : null}
        <BlockNoteRenderer body={article.body} />
        {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void confirm()} disabled={pending}>
            {pending ? "Ukládám…" : "Beru na vědomí / Potvrzuji přečtení"}
          </Button>
          {canSnooze ? (
            <Button type="button" variant="outline" onClick={snooze}>
              Připomenout později
            </Button>
          ) : (
            <Button type="button" variant="outline" disabled>
              Odložit lze za {remaining} s
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
