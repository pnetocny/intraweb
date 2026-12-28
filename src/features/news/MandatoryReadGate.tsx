"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";

export type PendingMandatoryArticle = {
  id: string;
  title: string;
  perex: string;
  body: unknown;
  version: number;
};

export function MandatoryReadGate({ article }: { article: PendingMandatoryArticle }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
            Tuto zprávu musíte potvrdit. Okno nelze přeskočit klávesou Esc ani kliknutím mimo.
          </DialogDescription>
        </DialogHeader>
        <h2 className="text-[length:22px] font-[650] leading-[30px] text-[var(--text-primary)]">{article.title}</h2>
        <p className="text-[length:14px] leading-5 text-[var(--text-muted)]">{article.perex}</p>
        <BlockNoteRenderer body={article.body} />
        {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
        <Button type="button" onClick={() => void confirm()} disabled={pending}>
          {pending ? "Ukládám…" : "Přečetl/a jsem a beru na vědomí"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
