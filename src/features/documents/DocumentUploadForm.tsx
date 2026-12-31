"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { TagPicker } from "@/features/taxonomy/TagPicker";
import { AudiencePicker } from "@/features/taxonomy/AudiencePicker";
import { formatFileSize } from "@/lib/content-query";

type CategoryOption = { id: string; name: string };
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".xlsx", ".txt"];

function extensionOf(fileName: string): string {
  const lower = fileName.toLowerCase();
  const dot = lower.lastIndexOf(".");
  return dot > 0 && dot < lower.length - 1 ? lower.slice(dot) : "";
}

export function DocumentUploadForm({
  canPublish,
  maxUploadMb = 25,
}: {
  canPublish: boolean;
  maxUploadMb?: number;
}) {
  const router = useRouter();
  const maxUploadBytes = Math.floor(maxUploadMb * 1024 * 1024);

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [isQuickLink, setIsQuickLink] = useState(false);
  const [publish, setPublish] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void fetch("/api/v1/categories")
      .then((response) => response.json())
      .then((payload: { data?: CategoryOption[] }) => {
        const rows = payload.data ?? [];
        setCategories(rows);
        setCategoryId(rows[0]?.id ?? "");
      })
      .catch(() => setCategories([]));
  }, []);

  function handleFileChange(nextFile: File | null) {
    setFile(nextFile);
    if (!nextFile) {
      setError(null);
      return;
    }
    if (!ALLOWED_EXTENSIONS.includes(extensionOf(nextFile.name))) {
      setError("Nepodporovaný formát. Povolené jsou pouze soubory PDF, DOCX, XLSX a TXT.");
      return;
    }
    if (nextFile.size === 0) {
      setError("Vybraný soubor je prázdný.");
      return;
    }
    if (nextFile.size > maxUploadBytes) {
      setError(
        `Vybraný soubor má ${formatFileSize(nextFile.size)} a překračuje povolený limit ${maxUploadMb} MB.`,
      );
      return;
    }
    setError(null);
  }

  async function submit() {
    if (!file) {
      setError("Vyberte soubor PDF, DOCX, XLSX nebo TXT.");
      return;
    }
    if (!ALLOWED_EXTENSIONS.includes(extensionOf(file.name))) {
      setError("Nepodporovaný formát. Povolené jsou pouze soubory PDF, DOCX, XLSX a TXT.");
      return;
    }
    if (file.size === 0) {
      setError("Vybraný soubor je prázdný.");
      return;
    }
    if (file.size > maxUploadBytes) {
      setError(`Vybraný soubor má ${formatFileSize(file.size)} a překračuje povolený limit ${maxUploadMb} MB.`);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("title", title || file.name);
      form.set("description", description);
      form.set("categoryId", categoryId);
      form.set("tags", JSON.stringify(tags));
      form.set("groupIds", JSON.stringify(groupIds));
      form.set("isQuickLink", isQuickLink ? "true" : "false");
      form.set("publish", publish && canPublish ? "true" : "false");
      const response = await fetch("/api/v1/documents", { method: "POST", body: form });
      if (response.status === 413) {
        setError(`Soubor překročil přenosový limit serveru (max. ${maxUploadMb} MB).`);
        return;
      }
      let body: { error?: { message?: string; details?: Array<{ issue: string }> } } = {};
      try {
        body = (await response.json()) as typeof body;
      } catch {
        // Server nevrátil JSON
      }
      if (!response.ok) {
        const issue = body.error?.details?.[0]?.issue;
        setError(
          issue === "max_tags"
            ? "Na dokument lze přiřadit nejvýše 5 štítků."
            : issue === "file_too_large"
              ? `Soubor překračuje povolený limit velikosti (${maxUploadMb} MB).`
              : (body.error?.message ?? `Nahrání se nezdařilo (HTTP ${response.status}).`),
        );
        return;
      }
      router.push("/sprava/dokumenty");
      router.refresh();
    } catch {
      setError("Spojení se serverem při nahrávání selhalo. Zkuste to znovu.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="flex max-w-[var(--article-max)] flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-[length:13px] leading-5 text-[var(--text-primary)]"
      >
        <Info className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" aria-hidden />
        <p className="text-[var(--text-muted)]">
          Povolené formáty: <strong className="text-[var(--text-primary)]">PDF, DOCX, XLSX, TXT</strong> · Max.
          velikost souboru: <strong className="text-[var(--text-primary)]">{maxUploadMb} MB</strong> · Max. počet
          štítků: <strong className="text-[var(--text-primary)]">5</strong>.
        </p>
      </div>
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Název
        <Input value={title} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Popis
        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Soubor *
        <Input
          type="file"
          accept=".pdf,.docx,.xlsx,.txt,application/pdf,text/plain"
          onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
          required
        />
        {file ? (
          <span className="text-[length:12px] font-normal text-[var(--text-muted)]">
            Vybráno: {file.name} ({formatFileSize(file.size)})
          </span>
        ) : null}
      </label>
      <label className="flex flex-col gap-1 text-[length:14px] font-medium">
        Kategorie *
        <select
          className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[var(--text-primary)]"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </label>
      <TagPicker value={tags} onChange={setTags} />
      <label className="flex items-center gap-2 text-[length:14px]">
        <Checkbox checked={isQuickLink} onChange={(event) => setIsQuickLink(event.target.checked)} />
        Zobrazit v rychlých odkazech
      </label>
      {canPublish ? (
        <label className="flex items-center gap-2 text-[length:14px]">
          <Checkbox checked={publish} onChange={(event) => setPublish(event.target.checked)} />
          Publikovat ihned
        </label>
      ) : null}
      <AudiencePicker value={groupIds} onChange={setGroupIds} />
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Nahrávám…" : "Nahrát dokument"}
      </Button>
    </form>
  );
}
