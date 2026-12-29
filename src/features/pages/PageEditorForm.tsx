"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DynamicEditor } from "@/features/editor/DynamicEditor";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import { EditorImportButton } from "@/features/editor/EditorImportButton";
import { AudiencePicker } from "@/features/taxonomy/AudiencePicker";
import { EMPTY_BLOCKNOTE_BODY, parseBlockNoteBody, type BlockNoteBlock } from "@/lib/blocknote-content";

export function PageEditorForm({ pageId, canPublish }: { pageId?: string; canPublish: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState<BlockNoteBlock[]>(EMPTY_BLOCKNOTE_BODY);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [loadedPageId, setLoadedPageId] = useState<string | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const editorReady = !pageId || loadedPageId === pageId;
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pageId) {
      return;
    }
    let cancelled = false;
    void fetch(`/api/v1/pages?view=adminPreview`)
      .then((response) => response.json())
      .then((payload: { data?: Array<Record<string, unknown>> }) => {
        if (cancelled) {
          return;
        }
        const page = payload.data?.find((item) => item.id === pageId);
        if (!page) {
          setLoadedPageId(pageId);
          return;
        }
        setTitle(String(page.title ?? ""));
        setBody(parseBlockNoteBody(page.body) ?? EMPTY_BLOCKNOTE_BODY);
        setGroupIds(Array.isArray(page.groupIds) ? page.groupIds.filter((id): id is string => typeof id === "string") : []);
        setEditorKey((current) => current + 1);
        setLoadedPageId(pageId);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedPageId(pageId);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pageId]);

  async function save(status?: "PUBLISHED") {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(pageId ? `/api/v1/pages/${pageId}` : "/api/v1/pages", {
        method: pageId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, groupIds, status }),
      });
      const payload = (await response.json()) as {
        data?: { id: string };
        error?: { message: string; details?: Array<{ issue: string }> };
      };
      if (!response.ok) {
        const issue = payload.error?.details?.[0]?.issue;
        const message =
          issue === "unsafe_url"
            ? "Obsah obsahuje nepovolenou URL adresu."
            : issue === "invalid_color"
              ? "Obsah používá barvu mimo povolenou brand paletu."
              : (payload.error?.message ?? "Stránku se nepodařilo uložit.");
        setError(message);
        return;
      }
      if (!pageId && status === "PUBLISHED" && payload.data?.id) {
        const publishResponse = await fetch(`/api/v1/pages/${payload.data.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "PUBLISHED" }),
        });
        if (!publishResponse.ok) {
          const publishPayload = (await publishResponse.json()) as { error?: { message: string } };
          setError(publishPayload.error?.message ?? "Koncept stránky byl uložen, ale publikace se nezdařila.");
          return;
        }
      }
      router.push("/sprava/aktuality");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="flex max-w-[var(--article-max)] flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Název *
        <Input value={title} onChange={(event) => setTitle(event.target.value)} required />
      </label>
      <AudiencePicker value={groupIds} onChange={setGroupIds} />
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-[length:14px] font-medium">Obsah</p>
          <div className="flex flex-wrap items-start gap-1">
            <EditorImportButton
              currentBody={body}
              onImported={(blocks) => {
                setBody(blocks);
                setEditorKey((current) => current + 1);
                setMode("edit");
              }}
            />
            <Button
              type="button"
              size="sm"
              variant={mode === "edit" ? "default" : "outline"}
              onClick={() => setMode("edit")}
            >
              Editor
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "preview" ? "default" : "outline"}
              onClick={() => setMode("preview")}
            >
              Náhled čtenáře
            </Button>
          </div>
        </div>
        {mode === "edit" ? (
          editorReady ? (
            <DynamicEditor
              key={`${pageId ?? "new"}-${editorKey}`}
              initialContent={body}
              onChange={setBody}
              entityType="PAGE"
              entityId={pageId}
            />
          ) : (
            <p className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-6 text-[length:14px] text-[var(--text-muted)]">
              Načítám obsah stránky…
            </p>
          )
        ) : (
          <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
            <BlockNoteRenderer body={body} />
          </div>
        )}
      </div>
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Ukládám…" : "Uložit koncept"}
        </Button>
        {canPublish ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => void save("PUBLISHED")}>
            Publikovat
          </Button>
        ) : null}
      </div>
    </form>
  );
}
