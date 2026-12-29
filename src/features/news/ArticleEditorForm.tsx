"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { DynamicEditor } from "@/features/editor/DynamicEditor";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import { EditorImportButton } from "@/features/editor/EditorImportButton";
import { TagPicker } from "@/features/taxonomy/TagPicker";
import { AudiencePicker } from "@/features/taxonomy/AudiencePicker";
import { EMPTY_BLOCKNOTE_BODY, parseBlockNoteBody, type BlockNoteBlock } from "@/lib/blocknote-content";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type CategoryOption = { id: string; name: string };

export function ArticleEditorForm({
  articleId,
  canPublish,
  canMarkMandatory = canPublish,
}: {
  articleId?: string;
  canPublish: boolean;
  canMarkMandatory?: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [perex, setPerex] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [body, setBody] = useState<BlockNoteBlock[]>(EMPTY_BLOCKNOTE_BODY);
  const [loadedArticleId, setLoadedArticleId] = useState<string | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const editorReady = !articleId || loadedArticleId === articleId;
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [isMandatory, setIsMandatory] = useState(false);
  const [requireNewConfirmation, setRequireNewConfirmation] = useState(false);
  const [status, setStatus] = useState<"DRAFT" | "PUBLISHED" | "ARCHIVED">("DRAFT");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void fetch("/api/v1/categories")
      .then((response) => response.json())
      .then((payload: { data?: CategoryOption[] }) => {
        const rows = payload.data ?? [];
        setCategories(rows);
        setCategoryId((current) => current || rows[0]?.id || "");
      });
  }, []);

  useEffect(() => {
    if (!articleId) {
      return;
    }
    let cancelled = false;
    void fetch(`/api/v1/articles/${articleId}?view=adminPreview`)
      .then((response) => response.json())
      .then((payload: { data?: Record<string, unknown> }) => {
        if (cancelled) {
          return;
        }
        const article = payload.data;
        if (!article) {
          setLoadedArticleId(articleId);
          return;
        }
        setTitle(String(article.title ?? ""));
        setPerex(String(article.perex ?? ""));
        setCategoryId(String((article.category as { id?: string } | undefined)?.id ?? article.categoryId ?? ""));
        setIsMandatory(article.isMandatory === true);
        setStatus((article.status as "DRAFT" | "PUBLISHED" | "ARCHIVED") ?? "DRAFT");
        setBody(parseBlockNoteBody(article.body) ?? EMPTY_BLOCKNOTE_BODY);
        const tagRows = Array.isArray(article.tags) ? article.tags : [];
        setTags(
          tagRows
            .map((row) => (row && typeof row === "object" && "tag" in row ? String((row as { tag: { name: string } }).tag.name) : ""))
            .filter(Boolean),
        );
        setGroupIds(Array.isArray(article.groupIds) ? article.groupIds.filter((id): id is string => typeof id === "string") : []);
        setEditorKey((current) => current + 1);
        setLoadedArticleId(articleId);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedArticleId(articleId);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [articleId]);

  async function save(nextStatus?: "DRAFT" | "PUBLISHED" | "ARCHIVED") {
    setPending(true);
    setError(null);
    try {
      const targetStatus = nextStatus ?? status;
      const payload = {
        title,
        perex,
        categoryId,
        tags,
        groupIds,
        body,
        isMandatory,
        requireNewConfirmation: isMandatory && requireNewConfirmation,
        status: targetStatus,
      };
      const response = await fetch(articleId ? `/api/v1/articles/${articleId}` : "/api/v1/articles", {
        method: articleId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as {
        data?: { id: string; slug?: string };
        error?: { message: string; details?: Array<{ issue: string }> };
      };
      if (!response.ok) {
        const issue = result.error?.details?.[0]?.issue;
        const message =
          issue === "max_tags"
            ? "Na článek lze přiřadit nejvýše 5 štítků."
            : issue === "unsafe_url"
              ? "Obsah obsahuje nepovolenou URL adresu."
              : issue === "invalid_color"
                ? "Obsah používá barvu mimo povolenou brand paletu."
                : (result.error?.message ?? "Uložení se nezdařilo.");
        setError(message);
        return;
      }

      if (!articleId && targetStatus === "PUBLISHED" && result.data?.id) {
        const publishResponse = await fetch(`/api/v1/articles/${result.data.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "PUBLISHED" }),
        });
        if (!publishResponse.ok) {
          const publishError = (await publishResponse.json()) as { error?: { message: string } };
          setError(publishError.error?.message ?? "Koncept byl uložen, ale publikace se nezdařila.");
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
      {canMarkMandatory ? (
        <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-3">
          <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">Nastavení článku</p>
          <label className="flex items-center gap-2 text-[length:14px]">
            <Checkbox checked={isMandatory} onChange={(event) => setIsMandatory(event.target.checked)} />
            Povinné čtení
          </label>
          {articleId && isMandatory ? (
            <div className="flex flex-col gap-1">
              <label className="flex items-center gap-2 text-[length:14px]">
                <Checkbox
                  checked={requireNewConfirmation}
                  onChange={(event) => setRequireNewConfirmation(event.target.checked)}
                />
                Vyžadovat nové potvrzení
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        className="rounded-full border border-[var(--border)] px-1.5 text-[length:12px] text-[var(--text-muted)]"
                        aria-label="Nápověda k novému potvrzení"
                      />
                    }
                  >
                    ?
                  </TooltipTrigger>
                  <TooltipContent>
                    Zvýší verzi zprávy (např. z v1 na v2) a vyžádá si nové potvrzení od všech příjemců. Nezaškrtávejte
                    při drobných opravách překlepů.
                  </TooltipContent>
                </Tooltip>
              </label>
              <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
                Zvýší verzi zprávy (např. z v1 na v2) a vyžádá si nové potvrzení od všech příjemců. Nezaškrtávejte při
                drobných opravách překlepů.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
      {!canPublish ? (
        <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[length:14px] text-[var(--text-primary)]">
          Vaše oprávnění umožňuje ukládat pouze koncepty — publikaci provede správce nebo vydavatel.
        </p>
      ) : null}
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Perex
        <Textarea value={perex} onChange={(event) => setPerex(event.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Kategorie *
        <select
          className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px]"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          required
        >
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </label>
      <TagPicker value={tags} onChange={setTags} />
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
              key={`${articleId ?? "new"}-${editorKey}`}
              initialContent={body}
              onChange={setBody}
              entityType="ARTICLE"
              entityId={articleId}
            />
          ) : (
            <p className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-6 text-[length:14px] text-[var(--text-muted)]">
              Načítám obsah článku…
            </p>
          )
        ) : (
          <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
            {perex.trim() ? <p className="intraweb-perex">{perex}</p> : null}
            <BlockNoteRenderer body={body} />
          </div>
        )}
      </div>
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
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
