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
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

type ParentOption = { id: string; title: string; parentId: string | null };

export function PageEditorForm({ pageId, canPublish }: { pageId?: string; canPublish: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState<BlockNoteBlock[]>(EMPTY_BLOCKNOTE_BODY);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [parentId, setParentId] = useState("");
  const [sortOrder, setSortOrder] = useState("0");
  const [isHub, setIsHub] = useState(false);
  const [parentOptions, setParentOptions] = useState<ParentOption[]>([]);
  const [loadedPageId, setLoadedPageId] = useState<string | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const editorReady = !pageId || loadedPageId === pageId;
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (pageId) {
      return;
    }
    let cancelled = false;
    void fetch(`/api/v1/pages?view=adminPreview`)
      .then((response) => response.json())
      .then((payload: { data?: Array<Record<string, unknown>> }) => {
        if (cancelled) {
          return;
        }
        setParentOptions(
          (payload.data ?? [])
            .filter((item) => typeof item.id === "string")
            .map((item) => ({
              id: String(item.id),
              title: String(item.title ?? ""),
              parentId: typeof item.parentId === "string" ? item.parentId : null,
            })),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pageId]);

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
        const pages = payload.data ?? [];
        setParentOptions(
          pages
            .filter((item) => typeof item.id === "string" && item.id !== pageId)
            .map((item) => ({
              id: String(item.id),
              title: String(item.title ?? ""),
              parentId: typeof item.parentId === "string" ? item.parentId : null,
            })),
        );
        const page = pages.find((item) => item.id === pageId);
        if (!page) {
          setLoadedPageId(pageId ?? null);
          return;
        }
        setTitle(String(page.title ?? ""));
        setBody(parseBlockNoteBody(page.body) ?? EMPTY_BLOCKNOTE_BODY);
        setGroupIds(Array.isArray(page.groupIds) ? page.groupIds.filter((id): id is string => typeof id === "string") : []);
        setParentId(typeof page.parentId === "string" ? page.parentId : "");
        setSortOrder(String(typeof page.sortOrder === "number" ? page.sortOrder : 0));
        setIsHub(page.isHub === true);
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
        body: JSON.stringify({
          title,
          body,
          groupIds,
          status,
          parentId: parentId || null,
          sortOrder: Number(sortOrder),
          isHub,
        }),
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
              : issue === "self_parent"
                ? "Stránka nemůže být nadřazená sama sobě."
                : issue === "cycle"
                  ? "Toto zařazení by vytvořilo cyklus ve stromu stránek."
                  : issue === "parent_not_found"
                    ? "Nadřazená stránka nebyla nalezena."
                    : issue === "invalid_sort_order"
                      ? "Pořadí musí být celé číslo od 0 do 9999."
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
      router.push("/sprava/stranky");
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
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Nadřazená stránka (rozcestník)
        <select
          className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
          value={parentId}
          onChange={(event) => setParentId(event.target.value)}
        >
          <option value="">Žádná — stránka je v kořeni</option>
          {parentOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.title}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Pořadí (sortOrder)
        <Input
          type="number"
          min={0}
          max={9999}
          value={sortOrder}
          onChange={(event) => setSortOrder(event.target.value)}
        />
      </label>
      <div className="flex items-center gap-3">
        <Switch checked={isHub} onCheckedChange={(checked) => setIsHub(checked === true)} id="page-is-hub" />
        <Label htmlFor="page-is-hub">Rozcestník pro podstránky</Label>
      </div>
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
      <AudiencePicker value={groupIds} onChange={setGroupIds} />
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
