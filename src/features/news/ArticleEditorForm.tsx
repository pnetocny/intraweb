"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { DynamicEditor } from "@/features/editor/DynamicEditor";
import { TagInput } from "@/features/taxonomy/TagInput";
import { AudiencePicker } from "@/features/taxonomy/AudiencePicker";
import { EMPTY_BLOCKNOTE_BODY, parseBlockNoteBody, type BlockNoteBlock } from "@/lib/blocknote-content";

type CategoryOption = { id: string; name: string };

export function ArticleEditorForm({
  articleId,
  canPublish,
}: {
  articleId?: string;
  canPublish: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [perex, setPerex] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [body, setBody] = useState<BlockNoteBlock[]>(EMPTY_BLOCKNOTE_BODY);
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
    void fetch(`/api/v1/articles/${articleId}?view=adminPreview`)
      .then((response) => response.json())
      .then((payload: { data?: Record<string, unknown> }) => {
        const article = payload.data;
        if (!article) {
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
      });
  }, [articleId]);

  async function save(nextStatus?: "DRAFT" | "PUBLISHED" | "ARCHIVED") {
    setPending(true);
    setError(null);
    try {
      const payload = {
        title,
        perex,
        categoryId,
        tags,
        groupIds,
        body,
        isMandatory,
        requireNewConfirmation,
        status: nextStatus ?? status,
      };
      const response = await fetch(articleId ? `/api/v1/articles/${articleId}` : "/api/v1/articles", {
        method: articleId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { data?: { id: string }; error?: { message: string; details?: Array<{ issue: string }> } };
      if (!response.ok) {
        const issue = result.error?.details?.[0]?.issue;
        setError(issue === "max_tags" ? "Na článek lze přiřadit nejvýše 5 štítků." : (result.error?.message ?? "Uložení se nezdařilo."));
        return;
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
      <TagInput value={tags} onChange={setTags} />
      <AudiencePicker value={groupIds} onChange={setGroupIds} />
      <div>
        <p className="mb-2 text-[length:14px] font-medium">Obsah</p>
        <DynamicEditor initialContent={body} onChange={setBody} />
      </div>
      {canPublish ? (
        <label className="flex items-center gap-2 text-[length:14px]">
          <Checkbox checked={isMandatory} onChange={(event) => setIsMandatory(event.target.checked)} />
          Povinné čtení
        </label>
      ) : null}
      {articleId && canPublish ? (
        <label className="flex items-center gap-2 text-[length:14px]">
          <Checkbox
            checked={requireNewConfirmation}
            onChange={(event) => setRequireNewConfirmation(event.target.checked)}
          />
          Vyžadovat nové potvrzení
        </label>
      ) : null}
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
