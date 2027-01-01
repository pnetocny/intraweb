"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ImageIcon, Plus, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ArticleCoverImage } from "@/features/news/ArticleCoverImage";
import { AudiencePicker } from "@/features/taxonomy/AudiencePicker";
import {
  POLL_RESULTS_POLICY_LABELS,
  type PollResultsPolicy,
  type PollStatus,
} from "@/features/polls/poll-types";

type OptionRow = { id?: string; label: string };

type CategoryOption = { id: string; name: string };
type ArticleOption = { id: string; title: string };

function toLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) {
    return "";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function PollEditorForm({
  pollId,
  initial,
  categories,
  articles,
  canPublish,
}: {
  pollId?: string;
  initial?: {
    title: string;
    description: string | null;
    status: PollStatus;
    isMultipleChoice: boolean;
    isAnonymous: boolean;
    allowChangeVote: boolean;
    showResultsPolicy: PollResultsPolicy;
    closesAt: string | null;
    categoryId: string | null;
    articleId: string | null;
    coverMediaId?: string | null;
    groupIds: string[];
    options: OptionRow[];
  };
  categories: CategoryOption[];
  articles: ArticleOption[];
  canPublish: boolean;
}) {
  const router = useRouter();
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [coverMediaId, setCoverMediaId] = useState<string | null>(initial?.coverMediaId ?? null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [coverNotice, setCoverNotice] = useState<string | null>(null);
  const [options, setOptions] = useState<OptionRow[]>(
    initial && initial.options.length >= 2 ? initial.options : [{ label: "" }, { label: "" }],
  );
  const [isMultipleChoice, setIsMultipleChoice] = useState(initial?.isMultipleChoice ?? false);
  const [isAnonymous, setIsAnonymous] = useState(initial?.isAnonymous ?? false);
  const [allowChangeVote, setAllowChangeVote] = useState(initial?.allowChangeVote ?? false);
  const [showResultsPolicy, setShowResultsPolicy] = useState<PollResultsPolicy>(
    initial?.showResultsPolicy ?? "AFTER_VOTE",
  );
  const [closesAtLocal, setClosesAtLocal] = useState(toLocalDateTimeInput(initial?.closesAt));
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [articleId, setArticleId] = useState(initial?.articleId ?? "");
  const [groupIds, setGroupIds] = useState<string[]>(initial?.groupIds ?? []);
  const [status] = useState<PollStatus>(initial?.status ?? "DRAFT");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function addOption() {
    if (options.length >= 20) {
      return;
    }
    setOptions((current) => [...current, { label: "" }]);
  }

  function updateOption(index: number, label: string) {
    setOptions((current) => current.map((row, idx) => (idx === index ? { ...row, label } : row)));
  }

  function removeOption(index: number) {
    if (options.length <= 2) {
      return;
    }
    setOptions((current) => current.filter((_, idx) => idx !== index));
  }

  function moveOption(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= options.length) {
      return;
    }
    setOptions((current) => {
      const next = [...current];
      const currentRow = next[index];
      const swapRow = next[target];
      if (!currentRow || !swapRow) {
        return current;
      }
      next[index] = swapRow;
      next[target] = currentRow;
      return next;
    });
  }

  async function handleCoverUpload(file: File) {
    setCoverUploading(true);
    setCoverError(null);
    setCoverNotice(null);
    try {
      const formData = new FormData();
      formData.set("file", file);
      formData.set("entityType", "POLL");
      if (pollId) {
        formData.set("entityId", pollId);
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
      setCoverMediaId(payload.data.id);
      setCoverNotice("Náhledový obrázek byl nahrán — uloží se spolu s anketou.");
    } catch {
      setCoverError("Náhledový obrázek se nepodařilo nahrát.");
    } finally {
      setCoverUploading(false);
    }
  }

  async function save(targetStatus?: PollStatus) {
    setError(null);
    const cleanedTitle = title.trim();
    if (!cleanedTitle) {
      setError("Vyplňte otázku ankety.");
      return;
    }
    const cleanedOptions = options
      .map((opt) => ({ id: opt.id, label: opt.label.trim() }))
      .filter((opt) => opt.label.length > 0);
    if (cleanedOptions.length < 2) {
      setError("Zadejte alespoň 2 neprázdné možnosti.");
      return;
    }

    let closesAtIso: string | null = null;
    if (closesAtLocal.trim()) {
      const parsedDate = new Date(closesAtLocal);
      if (Number.isNaN(parsedDate.getTime())) {
        setError("Datum uzavření ankety není platné.");
        return;
      }
      closesAtIso = parsedDate.toISOString();
    }

    setPending(true);
    try {
      const nextStatus = targetStatus ?? status;
      const response = await fetch(pollId ? `/api/v1/polls/${pollId}` : "/api/v1/polls", {
        method: pollId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cleanedTitle,
          description: description.trim() || null,
          options: cleanedOptions,
          isMultipleChoice,
          isAnonymous,
          allowChangeVote,
          showResultsPolicy,
          closesAt: closesAtIso,
          categoryId: categoryId || null,
          articleId: articleId || null,
          coverMediaId: coverMediaId || null,
          groupIds,
          status: nextStatus,
        }),
      });
      const payload = (await response.json()) as {
        data?: { id: string };
        error?: { message: string };
      };
      if (!response.ok) {
        setError(payload.error?.message ?? "Anketu se nepodařilo uložit.");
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
      noValidate
      className="flex max-w-[var(--article-max)] flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="poll-title">Otázka ankety *</Label>
          <Input
            id="poll-title"
            value={title}
            maxLength={240}
            placeholder="Např. Který termín firemního setkání vám nejvíce vyhovuje?"
            onChange={(event) => setTitle(event.target.value)}
            required
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="poll-description">Krátký popis (volitelné)</Label>
          <Textarea
            id="poll-description"
            rows={2}
            value={description}
            maxLength={1000}
            placeholder="Doplňující kontext k hlasování…"
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
      </div>

      <section className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">
              Náhledový obrázek (volitelné)
            </h2>
            <p className="text-[length:12px] text-[var(--text-muted)]">
              Obrázek se zobrazí v kartě ankety na Domů i v Aktualitách stejně jako u článků (JPEG, PNG, WebP).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={coverInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) {
                  void handleCoverUpload(file);
                }
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={coverUploading}
              onClick={() => coverInputRef.current?.click()}
            >
              <Upload className="size-4" aria-hidden />
              {coverUploading ? "Nahrávám…" : coverMediaId ? "Změnit obrázek" : "Nahrát obrázek"}
            </Button>
            {coverMediaId ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={coverUploading}
                onClick={() => {
                  setCoverMediaId(null);
                  setCoverNotice(null);
                  setCoverError(null);
                }}
              >
                <Trash2 className="size-4" aria-hidden />
                Odebrat obrázek
              </Button>
            ) : null}
          </div>
        </div>
        {coverMediaId ? (
          <div className="max-w-sm overflow-hidden rounded-[var(--radius)] border border-[var(--border)]">
            <ArticleCoverImage src={`/api/v1/media/${coverMediaId}`} className="aspect-video w-full" />
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] px-3 py-4 text-[length:13px] text-[var(--text-muted)]">
            <ImageIcon className="size-4 shrink-0" aria-hidden />
            <span>Bez vlastního obrázku se v kartě ankety zobrazí zástupná plocha s ikonou ankety.</span>
          </div>
        )}
        {coverError ? (
          <p role="alert" className="text-[length:13px] text-[var(--status-danger)]">
            {coverError}
          </p>
        ) : null}
        {coverNotice ? (
          <p role="status" className="text-[length:13px] text-[var(--status-success)]">
            {coverNotice}
          </p>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">Možnosti odpovědi *</h2>
            <p className="text-[length:12px] text-[var(--text-muted)]">
              Každá možnost má vlastní řádek (čárky uvnitř textu jsou bezpečně zachovány). Minimálně 2 možnosti.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={options.length >= 20}
            onClick={addOption}
          >
            <Plus className="size-4" aria-hidden />
            Přidat možnost
          </Button>
        </div>

        <ul className="flex flex-col gap-2">
          {options.map((option, index) => (
            <li key={option.id ?? `opt-${index}`} className="flex items-center gap-2">
              <span className="w-6 shrink-0 text-right text-[length:13px] font-medium text-[var(--text-muted)]">
                {index + 1}.
              </span>
              <Input
                value={option.label}
                maxLength={200}
                placeholder={`Možnost ${index + 1}`}
                aria-label={`Možnost ${index + 1}`}
                onChange={(event) => updateOption(index, event.target.value)}
              />
              <Button
                type="button"
                size="icon"
                variant="outline"
                disabled={index === 0}
                aria-label={`Posunout možnost ${index + 1} nahoru`}
                onClick={() => moveOption(index, -1)}
              >
                <ArrowUp className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                disabled={index === options.length - 1}
                aria-label={`Posunout možnost ${index + 1} dolů`}
                onClick={() => moveOption(index, 1)}
              >
                <ArrowDown className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                disabled={options.length <= 2}
                aria-label={`Odebrat možnost ${index + 1}`}
                onClick={() => removeOption(index)}
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">Pravidla hlasování</h2>

        <div className="flex flex-col gap-3">
          <label className="flex items-center justify-between gap-3 text-[length:14px] text-[var(--text-primary)]">
            <span>
              <span className="block font-medium">Více odpovědí</span>
              <span className="block text-[length:12px] text-[var(--text-muted)]">
                Umožní vybrat více možností současně (zaškrtávací pole).
              </span>
            </span>
            <Switch checked={isMultipleChoice} onCheckedChange={(checked) => setIsMultipleChoice(Boolean(checked))} />
          </label>

          <label className="flex items-center justify-between gap-3 text-[length:14px] text-[var(--text-primary)]">
            <span>
              <span className="block font-medium">Anonymní anketa</span>
              <span className="block text-[length:12px] text-[var(--text-muted)]">
                Výsledky ani CSV export nebudou obsahovat jméno, e-mail ani ID hlasujícího.
              </span>
            </span>
            <Switch checked={isAnonymous} onCheckedChange={(checked) => setIsAnonymous(Boolean(checked))} />
          </label>

          <label className="flex items-center justify-between gap-3 text-[length:14px] text-[var(--text-primary)]">
            <span>
              <span className="block font-medium">Povolit změnu hlasu</span>
              <span className="block text-[length:12px] text-[var(--text-muted)]">
                Dokud je anketa otevřená, uživatel může svůj hlas upravit.
              </span>
            </span>
            <Switch checked={allowChangeVote} onCheckedChange={(checked) => setAllowChangeVote(Boolean(checked))} />
          </label>
        </div>

        <div className="grid gap-4 border-t border-[var(--border)] pt-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="poll-results-policy">Kdy ukázat výsledky čtenářům</Label>
            <select
              id="poll-results-policy"
              className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
              value={showResultsPolicy}
              onChange={(event) => setShowResultsPolicy(event.target.value as PollResultsPolicy)}
            >
              {(["AFTER_VOTE", "ALWAYS", "AFTER_CLOSE"] as const).map((policy) => (
                <option key={policy} value={policy}>
                  {POLL_RESULTS_POLICY_LABELS[policy]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="poll-closes-at">Uzavření ankety (volitelné)</Label>
            <Input
              id="poll-closes-at"
              type="datetime-local"
              value={closesAtLocal}
              onChange={(event) => setClosesAtLocal(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="poll-category">Kategorie (volitelné)</Label>
            <select
              id="poll-category"
              className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">Bez kategorie</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="poll-article">Připojit pod článek (volitelné)</Label>
            <select
              id="poll-article"
              className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
              value={articleId}
              onChange={(event) => setArticleId(event.target.value)}
            >
              <option value="">Samostatná anketa ve feedu</option>
              {articles.map((article) => (
                <option key={article.id} value={article.id}>
                  {article.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <AudiencePicker value={groupIds} onChange={setGroupIds} />

      {!canPublish ? (
        <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[length:14px] text-[var(--text-primary)]">
          Vaše oprávnění umožňuje ukládat pouze koncepty — publikaci provede správce nebo vydavatel.
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-[length:14px] text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Ukládám…" : pollId && status === "PUBLISHED" ? "Uložit změny" : "Uložit koncept"}
        </Button>
        {canPublish && status !== "PUBLISHED" ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => void save("PUBLISHED")}>
            Publikovat
          </Button>
        ) : null}
      </div>
    </form>
  );
}
