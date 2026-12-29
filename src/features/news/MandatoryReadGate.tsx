"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import {
  canSnoozeMandatoryModal,
  remainingSnoozeGuardSeconds,
  shouldOpenMandatoryModal,
  snoozeStorageKey,
} from "@/lib/mandatory-snooze";

export type PendingMandatoryArticle = {
  id: string;
  title: string;
  perex: string;
  body: unknown;
  version: number;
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

export function MandatoryReadExperience({
  userId,
  reminderMinutes,
  articles,
}: {
  userId: string;
  reminderMinutes: number;
  articles: PendingMandatoryArticle[];
}) {
  const article = articles[0];
  const [forceOpen, setForceOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const snoozeSnapshot = useSyncExternalStore(
    subscribeSnooze,
    () => (article ? String(readSnoozedAt(userId, article) ?? "") : ""),
    () => "",
  );
  const snoozedAt = snoozeSnapshot ? Number(snoozeSnapshot) : null;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!article) {
    return null;
  }

  const modalOpen = shouldOpenMandatoryModal({
    snoozedAt: Number.isFinite(snoozedAt) ? snoozedAt : null,
    now,
    reminderMinutes,
    forceOpen,
  });

  return (
    <>
      <div
        className="fixed inset-x-0 top-[var(--topbar-height)] z-30 border-b border-[var(--status-warning)] bg-[var(--status-warning-bg)] px-4 py-2"
        role="status"
      >
        <div className="mx-auto flex max-w-[var(--content-max)] flex-wrap items-center justify-between gap-2">
          <p className="text-[length:14px] font-semibold leading-5 text-[var(--text-primary)]">
            Máte nepřečtenou povinnou zprávu: {article.title}
          </p>
          <Button type="button" size="sm" onClick={() => setForceOpen(true)}>
            Přečíst a potvrdit
          </Button>
        </div>
      </div>
      <div className="h-12" aria-hidden />
      {modalOpen ? (
        <MandatoryReadGate
          userId={userId}
          article={article}
          onSnooze={() => {
            setForceOpen(false);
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
  onSnooze,
}: {
  userId: string;
  article: PendingMandatoryArticle;
  onSnooze: () => void;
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

  const canSnooze = canSnoozeMandatoryModal(elapsed);
  const remaining = remainingSnoozeGuardSeconds(elapsed);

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
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  function snooze() {
    if (!canSnoozeMandatoryModal(Date.now() - openedAt)) {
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
            Tuto zprávu musíte potvrdit. Prvních 10 sekund okno nelze odložit. Klávesa Esc ani kliknutí mimo okno nezavřou.
          </DialogDescription>
        </DialogHeader>
        <h2 className="text-[length:22px] font-[650] leading-[30px] text-[var(--text-primary)]">{article.title}</h2>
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
