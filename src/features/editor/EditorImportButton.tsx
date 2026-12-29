"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { BlockNoteBlock } from "@/lib/blocknote-content";

function hasDraftContent(blocks: BlockNoteBlock[]): boolean {
  return blocks.some((block) => {
    if (typeof block.content === "string") {
      return block.content.trim().length > 0;
    }
    if (Array.isArray(block.content) && block.content.length > 0) {
      return true;
    }
    return Boolean(block.children && block.children.length > 0);
  });
}

export function EditorImportButton({
  currentBody,
  onImported,
}: {
  currentBody: BlockNoteBlock[];
  onImported: (blocks: BlockNoteBlock[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function importFile(file: File) {
    setPending(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/v1/editor/import", { method: "POST", body: form });
      const payload = (await response.json()) as {
        data?: { blocks: BlockNoteBlock[] };
        error?: { message: string; details?: Array<{ issue: string }> };
      };
      if (!response.ok || !payload.data?.blocks) {
        const issue = payload.error?.details?.[0]?.issue;
        setError(
          issue === "unsupported_extension"
            ? "Podporované jsou jen soubory DOCX, MD a TXT."
            : (payload.error?.message ?? "Import se nezdařil."),
        );
        return;
      }
      onImported(payload.data.blocks);
    } finally {
      setPending(false);
      setPendingFile(null);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <input
        ref={inputRef}
        type="file"
        accept=".docx,.md,.txt,text/plain,text/markdown"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) {
            return;
          }
          if (hasDraftContent(currentBody)) {
            setPendingFile(file);
            return;
          }
          void importFile(file);
        }}
      />
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => inputRef.current?.click()}>
        {pending ? "Importuji…" : "Importovat text ze souboru"}
      </Button>
      {error ? <p className="text-[length:12px] text-[var(--status-danger)]">{error}</p> : null}
      <Dialog open={pendingFile !== null} onOpenChange={(open) => (!open ? setPendingFile(null) : undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Přepsat rozepsaný obsah?</DialogTitle>
            <DialogDescription>
              Import nahradí aktuální obsah editoru. Změny se uloží až po ruční kontrole a uložení konceptu.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingFile(null)}>
              Zrušit
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={() => {
                if (pendingFile) {
                  void importFile(pendingFile);
                }
              }}
            >
              Importovat
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
