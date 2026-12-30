"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImageIcon, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { DynamicEditor } from "@/features/editor/DynamicEditor";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import { EditorImportButton } from "@/features/editor/EditorImportButton";
import { ArticleCoverImage } from "@/features/news/ArticleCoverImage";
import { parseCoverMediaId, resolveArticleCoverSrc } from "@/features/dashboard/article-cover";
import { TagPicker } from "@/features/taxonomy/TagPicker";
import { AudiencePicker } from "@/features/taxonomy/AudiencePicker";
import { EMPTY_BLOCKNOTE_BODY, parseBlockNoteBody, type BlockNoteBlock } from "@/lib/blocknote-content";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type CategoryOption = { id: string; name: string };

export function ArticleEditorForm({
  articleId,
  initialCoverMediaId = null,
  canPublish,
  canMarkMandatory = canPublish,
  maxMediaUploadMb = 10,
}: {
  articleId?: string;
  initialCoverMediaId?: string | null;
  canPublish: boolean;
  canMarkMandatory?: boolean;
  maxMediaUploadMb?: number;
}) {
  const router = useRouter();
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState("");
  const [perex, setPerex] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [body, setBody] = useState<BlockNoteBlock[]>(EMPTY_BLOCKNOTE_BODY);
  const [coverMediaId, setCoverMediaId] = useState<string | null>(initialCoverMediaId);
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [coverNotice, setCoverNotice] = useState<string | null>(null);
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
        const parsedCover = parseCoverMediaId(article.coverPath ?? null);
        setCoverMediaId(parsedCover.ok ? parsedCover.mediaId : null);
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

  async function persistCoverOnExistingArticle(nextCoverMediaId: string | null): Promise<boolean> {
    if (!articleId) {
      return true;
    }
    const patchRes = await fetch(`/api/v1/articles/${articleId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coverMediaId: nextCoverMediaId }),
    });
    if (!patchRes.ok) {
      const patchPayload = (await patchRes.json().catch(() => null)) as { error?: { message: string } } | null;
      setCoverError(patchPayload?.error?.message ?? "Náhledový obrázek se nepodařilo uložit k článku.");
      return false;
    }
    router.refresh();
    return true;
  }

  async function handleCoverUpload(file: File) {
    setCoverUploading(true);
    setCoverError(null);
    setCoverNotice(null);
    try {
      const formData = new FormData();
      formData.set("file", file);
      formData.set("entityType", "ARTICLE");
      if (articleId) {
        formData.set("entityId", articleId);
      }
      const response = await fetch("/api/v1/media", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as {
        data?: { id: string; url: string };
        error?: { message: string };
      };
      if (!response.ok || !payload.data?.id) {
        setCoverError(payload.error?.message ?? "Náhledový obrázek se nepodařilo nahrát.");
        return;
      }
      const uploadedId = payload.data.id;
      const saved = await persistCoverOnExistingArticle(uploadedId);
      if (!saved) {
        return;
      }
      setCoverMediaId(uploadedId);
      setCoverNotice(
        articleId
          ? "Náhledový obrázek byl nahrán a uložen."
          : "Náhledový obrázek byl nahrán — uloží se spolu s článkem.",
      );
    } catch {
      setCoverError("Náhledový obrázek se nepodařilo nahrát.");
    } finally {
      setCoverUploading(false);
    }
  }

  async function handleCoverRemove() {
    setCoverUploading(true);
    setCoverError(null);
    setCoverNotice(null);
    try {
      const saved = await persistCoverOnExistingArticle(null);
      if (!saved) {
        return;
      }
      setCoverMediaId(null);
      setCoverNotice(articleId ? "Náhledový obrázek byl odebrán." : null);
    } catch {
      setCoverError("Náhledový obrázek se nepodařilo odebrat.");
    } finally {
      setCoverUploading(false);
    }
  }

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
        coverMediaId,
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
      <section className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[length:15px] font-semibold text-[var(--text-primary)]">
            Náhledový obrázek (záhlaví a karta aktuality)
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={coverInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              className="sr-only"
              aria-label="Vybrat náhledový obrázek"
              onChange={(event) => {
                const selectedFile = event.target.files?.[0];
                event.target.value = "";
                if (selectedFile) {
                  void handleCoverUpload(selectedFile);
                }
              }}
            />
            <Button
              type="button"
              size="sm"
              variant={coverMediaId ? "outline" : "default"}
              disabled={!editorReady || coverUploading || pending}
              onClick={() => coverInputRef.current?.click()}
            >
              <Upload className="size-3.5" aria-hidden />
              {coverUploading ? "Nahrávám…" : coverMediaId ? "Změnit" : "Nahrát obrázek"}
            </Button>
            {coverMediaId ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!editorReady || coverUploading || pending}
                onClick={() => void handleCoverRemove()}
              >
                <Trash2 className="size-3.5" aria-hidden />
                Odebrat
              </Button>
            ) : null}
          </div>
        </div>
        <div className="aspect-video w-full overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)]">
          {coverMediaId ? (
            <ArticleCoverImage src={`/api/v1/media/${coverMediaId}`} className="h-full w-full" />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-[var(--text-muted)]">
              <ImageIcon className="size-8" aria-hidden />
              <p className="text-[length:14px] font-medium text-[var(--text-primary)]">
                Zatím není nahraný náhledový obrázek
              </p>
              <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
                Poměr stran 16:9 · JPEG, PNG nebo WebP
              </p>
            </div>
          )}
        </div>
        {coverNotice ? <p className="text-[length:13px] text-[var(--status-info)]">{coverNotice}</p> : null}
        {coverError ? <p className="text-[length:13px] text-[var(--status-danger)]">{coverError}</p> : null}
        <div className="flex flex-col gap-1 text-[length:12px] leading-5 text-[var(--text-muted)]">
          <p>
            Povolené formáty: <strong className="font-medium text-[var(--text-primary)]">JPEG, PNG, WebP</strong> (bez SVG) ·
            Max. velikost: <strong className="font-medium text-[var(--text-primary)]">{maxMediaUploadMb} MB</strong> ·
            Doporučený poměr stran <strong className="font-medium text-[var(--text-primary)]">16:9</strong> (např.{" "}
            <code className="font-mono text-[length:11px]">1280 × 720 px</code>) — při jiném poměru se obrázek automaticky
            vystředí a ořízne bez deformace.
          </p>
          <p>
            Pokud náhledový obrázek nenahrajete, na kartě se automaticky použije první obrázek z obsahu článku (pokud jich
            je víc, vždy ten první). Pokud článek neobsahuje žádný obrázek, zobrazí se neutrální ikona.
          </p>
        </div>
      </section>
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
            {resolveArticleCoverSrc({ coverPath: coverMediaId, body }) ? (
              <ArticleCoverImage
                src={resolveArticleCoverSrc({ coverPath: coverMediaId, body })}
                className="mb-4 aspect-video w-full rounded-[var(--radius)]"
                hideWhenEmpty
              />
            ) : null}
            {perex.trim() ? <p className="intraweb-perex">{perex}</p> : null}
            <BlockNoteRenderer body={body} />
          </div>
        )}
      </div>
      <AudiencePicker value={groupIds} onChange={setGroupIds} />
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || coverUploading}>
          {pending ? "Ukládám…" : articleId && status === "PUBLISHED" ? "Uložit změny" : "Uložit koncept"}
        </Button>
        {canPublish && status !== "PUBLISHED" ? (
          <Button type="button" variant="outline" disabled={pending || coverUploading} onClick={() => void save("PUBLISHED")}>
            Publikovat
          </Button>
        ) : null}
      </div>
    </form>
  );
}
