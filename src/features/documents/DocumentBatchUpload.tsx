"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, FileText, FileType, Info, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TagPicker } from "@/features/taxonomy/TagPicker";
import { AudienceMatrixPicker } from "@/features/taxonomy/AudienceMatrixPicker";
import { documentFileKind, formatFileSize } from "@/lib/content-query";

const MAX_BATCH_FILES = 10;
const UPLOAD_CONCURRENCY = 2;
const DEFAULT_MAX_UPLOAD_MB = 25;
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".xlsx", ".txt"];
const STATUS_HELP =
  "Koncept = jen pro správce (mimo AI); Publikováno = viditelné pro cílovou skupinu a AI asistenta; Archivováno = skryté z knihovny i AI.";

type CategoryOption = { id: string; name: string };
type FileResult = { id: string; name: string; ok: boolean; message: string };
type QueueIssue = "unsupported_format" | "file_too_large" | "empty_file" | null;
type QueuedFile = {
  id: string;
  file: File;
  issue: QueueIssue;
};

function extensionOf(fileName: string): string {
  const base = fileName.toLowerCase();
  const index = base.lastIndexOf(".");
  if (index <= 0 || index === base.length - 1) {
    return "";
  }
  return base.slice(index);
}

function validateQueuedFile(file: File, maxUploadBytes: number): QueueIssue {
  if (!ALLOWED_EXTENSIONS.includes(extensionOf(file.name))) {
    return "unsupported_format";
  }
  if (file.size === 0) {
    return "empty_file";
  }
  if (file.size > maxUploadBytes) {
    return "file_too_large";
  }
  return null;
}

function issueLabel(issue: QueueIssue, maxUploadMb: number): string | null {
  if (issue === "unsupported_format") {
    return "Nepodporovaný formát — povoleno PDF, DOCX, XLSX, TXT";
  }
  if (issue === "file_too_large") {
    return `Soubor překračuje limit ${maxUploadMb} MB`;
  }
  if (issue === "empty_file") {
    return "Soubor je prázdný";
  }
  return null;
}

function issueMessage(issue: string | undefined, fallback: string, maxUploadMb: number): string {
  if (issue === "unsupported_extension") {
    return "Nepodporovaná přípona. Povolené jsou PDF, DOCX, XLSX a TXT.";
  }
  if (issue === "unsupported_mime") {
    return "Nepodporovaný typ souboru.";
  }
  if (issue === "content_mismatch") {
    return "Obsah souboru neodpovídá příponě.";
  }
  if (issue === "file_too_large") {
    return `Soubor překračuje povolenou velikost (${maxUploadMb} MB).`;
  }
  if (issue === "empty_file") {
    return "Soubor je prázdný.";
  }
  if (issue === "max_tags") {
    return "Na dokument lze přiřadit nejvýše 5 štítků.";
  }
  return fallback;
}

function QueueIcon({ fileName, mimeType }: { fileName: string; mimeType: string }) {
  const kind = documentFileKind(mimeType, fileName);
  if (kind === "XLSX") {
    return <FileSpreadsheet className="size-4 shrink-0 text-[var(--brand-primary)]" aria-hidden />;
  }
  if (kind === "DOCX") {
    return <FileType className="size-4 shrink-0 text-[var(--brand-primary)]" aria-hidden />;
  }
  return <FileText className="size-4 shrink-0 text-[var(--brand-primary)]" aria-hidden />;
}

export function DocumentBatchUpload({
  canPublish,
  maxUploadMb = DEFAULT_MAX_UPLOAD_MB,
}: {
  canPublish: boolean;
  maxUploadMb?: number;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const maxUploadBytes = Math.floor(maxUploadMb * 1024 * 1024);

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [status, setStatus] = useState<"DRAFT" | "PUBLISHED">("DRAFT");
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [results, setResults] = useState<FileResult[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [open, setOpen] = useState(false);

  const uploadable = useMemo(() => queue.filter((item) => item.issue === null), [queue]);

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

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    const next = [...queue];
    let duplicate = false;
    let overflow = false;
    for (const file of incoming) {
      const exists = next.some(
        (item) =>
          item.file.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified,
      );
      if (exists) {
        duplicate = true;
        continue;
      }
      if (next.length >= MAX_BATCH_FILES) {
        overflow = true;
        break;
      }
      next.push({
        id: crypto.randomUUID(),
        file,
        issue: validateQueuedFile(file, maxUploadBytes),
      });
    }
    setQueue(next);
    setResults([]);
    setNotice(duplicate ? "Stejný soubor už ve frontě je — nebyl přidán podruhé." : null);
    setError(overflow ? `Najednou lze nahrát nejvýše ${MAX_BATCH_FILES} souborů.` : null);
  }

  function removeFile(id: string) {
    setQueue((current) => current.filter((item) => item.id !== id));
    setNotice(null);
  }

  function clearQueue() {
    setQueue([]);
    setNotice(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function uploadOne(item: QueuedFile): Promise<FileResult> {
    try {
      const form = new FormData();
      form.set("file", item.file);
      form.set("title", item.file.name);
      form.set("description", "");
      form.set("categoryId", categoryId);
      form.set("tags", JSON.stringify(tags));
      form.set("groupIds", JSON.stringify(groupIds));
      form.set("isQuickLink", "false");
      form.set("publish", status === "PUBLISHED" && canPublish ? "true" : "false");

      const response = await fetch("/api/v1/documents", { method: "POST", body: form });
      if (response.status === 413) {
        return {
          id: item.id,
          name: item.file.name,
          ok: false,
          message: `Soubor překročil přenosový limit serveru (max. ${maxUploadMb} MB).`,
        };
      }
      let payload: { error?: { message?: string; details?: Array<{ issue: string }> } } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        // Server nevrátil JSON
      }
      if (!response.ok) {
        return {
          id: item.id,
          name: item.file.name,
          ok: false,
          message: issueMessage(
            payload.error?.details?.[0]?.issue,
            payload.error?.message ?? `Nahrání selhalo (HTTP ${response.status}).`,
            maxUploadMb,
          ),
        };
      }
      return { id: item.id, name: item.file.name, ok: true, message: "Nahráno." };
    } catch {
      return {
        id: item.id,
        name: item.file.name,
        ok: false,
        message: "Spojení se serverem při nahrávání selhalo.",
      };
    }
  }

  async function submit() {
    if (uploadable.length === 0) {
      setError("Vyberte alespoň jeden podporovaný soubor PDF, DOCX, XLSX nebo TXT v povoleném limitu.");
      return;
    }
    if (!categoryId) {
      setError("Vyberte kategorii.");
      return;
    }
    setPending(true);
    setError(null);
    setNotice(null);

    const skippedInvalid: FileResult[] = queue
      .filter((item) => item.issue !== null)
      .map((item) => ({
        id: item.id,
        name: item.file.name,
        ok: false,
        message: issueLabel(item.issue, maxUploadMb) ?? "Soubor nelze nahrát.",
      }));
    const toUpload = [...uploadable];
    const nextResults: FileResult[] = [...skippedInvalid];
    setResults([...nextResults]);

    try {
      for (let index = 0; index < toUpload.length; index += UPLOAD_CONCURRENCY) {
        const slice = toUpload.slice(index, index + UPLOAD_CONCURRENCY);
        const uploaded = await Promise.all(slice.map((item) => uploadOne(item)));
        nextResults.push(...uploaded);
        setResults([...nextResults]);
      }
    } finally {
      // Frontu po dokončení dávky vždy vyprázdníme, aby nedošlo k omylnému opětovnému nahrání stejných souborů.
      setQueue([]);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      const okCount = nextResults.filter((item) => item.ok).length;
      const failCount = nextResults.length - okCount;
      setNotice(
        failCount === 0
          ? `Nahráno ${okCount} souborů. Fronta byla automaticky vyprázdněna.`
          : `Nahráno ${okCount}, nenahráno ${failCount} (viz podrobnosti níže). Fronta byla vyprázdněna.`,
      );
      setPending(false);
      startTransition(() => {
        router.refresh();
      });
    }
  }

  const uploadButton = (
    <Button type="button" disabled={pending || uploadable.length === 0} onClick={() => void submit()}>
      {pending ? "Nahrávám…" : `Nahrát soubory (${uploadable.length})`}
    </Button>
  );

  return (
    <section className="mb-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Hromadné nahrání</h2>
        <Button type="button" variant="outline" onClick={() => setOpen((value) => !value)}>
          {open ? "Sbalit hromadné nahrání" : "+ Hromadně nahrát soubory"}
        </Button>
      </div>
      {open ? (
        <>
          <div
            role="note"
            className="mt-3 flex items-start gap-2.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-[length:13px] leading-5 text-[var(--text-primary)]"
          >
            <Info className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" aria-hidden />
            <div className="flex flex-col gap-0.5">
              <p className="font-semibold">Limity nahrávání dokumentů</p>
              <p className="text-[var(--text-muted)]">
                Povolené formáty: <strong className="text-[var(--text-primary)]">PDF, DOCX, XLSX, TXT</strong> · Max.
                velikost jednoho souboru: <strong className="text-[var(--text-primary)]">{maxUploadMb} MB</strong> ·
                Max. počet souborů v dávce: <strong className="text-[var(--text-primary)]">{MAX_BATCH_FILES}</strong>{" "}
                (nahrávání probíhá po dvou; po dokončení se fronta automaticky vyprázdní).
              </p>
            </div>
          </div>
          <div
            className={`mt-4 rounded-[var(--radius)] border border-dashed px-4 py-8 text-center transition-colors ${
              dragOver
                ? "border-[var(--brand-primary)] bg-[var(--surface-muted)]"
                : "border-[var(--border)] bg-[var(--surface)]"
            }`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              addFiles(event.dataTransfer.files);
            }}
          >
            <p className="text-[length:14px] text-[var(--text-primary)]">Přetáhněte soubory sem, nebo je vyberte z disku.</p>
            <input
              ref={fileInputRef}
              className="mt-3 block w-full text-[length:14px]"
              type="file"
              accept=".pdf,.docx,.xlsx,.txt,application/pdf,text/plain"
              multiple
              disabled={pending}
              onChange={(event) => {
                if (event.target.files) {
                  addFiles(event.target.files);
                }
                event.target.value = "";
              }}
            />
          </div>
          {notice ? (
            <p className="mt-3 text-[length:14px] font-medium text-[var(--text-primary)]" role="status">
              {notice}
            </p>
          ) : null}
          {queue.length > 0 ? (
            <div className="mt-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">
                  Fronta souborů ({queue.length}/{MAX_BATCH_FILES})
                </p>
                <div className="flex flex-wrap gap-2">
                  {uploadButton}
                  <Button type="button" variant="outline" disabled={pending} onClick={clearQueue}>
                    Vyčistit frontu
                  </Button>
                </div>
              </div>
              <ul className="flex flex-col gap-1.5">
                {queue.map((item) => {
                  const label = issueLabel(item.issue, maxUploadMb);
                  return (
                    <li
                      key={item.id}
                      className="flex min-w-0 items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                    >
                      <QueueIcon fileName={item.file.name} mimeType={item.file.type} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[length:14px] font-medium text-[var(--text-primary)]">{item.file.name}</p>
                        <p className="text-[length:12px] text-[var(--text-muted)]">{formatFileSize(item.file.size)}</p>
                      </div>
                      {label ? (
                        <span className="max-w-[16rem] rounded-full bg-[var(--status-danger-bg)] px-2 py-0.5 text-[length:12px] font-semibold text-[var(--status-danger)]">
                          {label}
                        </span>
                      ) : (
                        <span className="rounded-full bg-[var(--status-success-bg)] px-2 py-0.5 text-[length:12px] font-semibold text-[var(--status-success)]">
                          Připraveno
                        </span>
                      )}
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        disabled={pending}
                        aria-label={`Odebrat ${item.file.name}`}
                        onClick={() => removeFile(item.id)}
                      >
                        <X className="size-4" aria-hidden />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-1 text-[length:14px] font-medium">
              Kategorie
              <select
                className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[var(--text-primary)]"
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
            <label className="flex flex-col gap-1 text-[length:14px] font-medium">
              Stav
              <select
                className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[var(--text-primary)]"
                value={status}
                onChange={(event) => setStatus(event.target.value === "PUBLISHED" ? "PUBLISHED" : "DRAFT")}
              >
                <option value="DRAFT">Koncept</option>
                {canPublish ? <option value="PUBLISHED">Publikováno</option> : null}
              </select>
              <span className="text-[length:12px] font-normal leading-4 text-[var(--text-muted)]">{STATUS_HELP}</span>
            </label>
          </div>
          <div className="mt-4">
            <TagPicker value={tags} onChange={setTags} />
          </div>
          <div className="mt-4">
            <AudienceMatrixPicker value={groupIds} onChange={setGroupIds} />
          </div>
          {error ? <p className="mt-3 text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
          {queue.length > 0 ? <div className="mt-4">{uploadButton}</div> : null}
          {results.length > 0 ? (
            <div className="mt-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[length:13px] font-semibold text-[var(--text-primary)]">Výsledek nahrávání</p>
                <Button type="button" size="sm" variant="ghost" onClick={() => setResults([])}>
                  Skrýt přehled
                </Button>
              </div>
              <ul className="flex flex-col gap-1 text-[length:14px]">
                {results.map((result) => (
                  <li key={result.id} className={result.ok ? "text-[var(--status-success)]" : "text-[var(--status-danger)]"}>
                    {result.name}: {result.ok ? "Nahráno" : result.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
