"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TagPicker } from "@/features/taxonomy/TagPicker";
import { AudienceMatrixPicker } from "@/features/taxonomy/AudienceMatrixPicker";

const STATUS_HELP =
  "Koncept = jen pro správce (mimo AI); Publikováno = viditelné pro cílovou skupinu a AI asistenta; Archivováno = skryté z knihovny i AI.";

type CategoryOption = { id: string; name: string };
type DocumentStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

type ManagedDocumentDetail = {
  id: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  status: DocumentStatus;
  tags: Array<{ tag: { name: string } }>;
  groupIds: string[];
};

export function DocumentEditSheet({
  documentId,
  canPublish,
  onClose,
  onSaved,
}: {
  documentId: string | null;
  canPublish: boolean;
  onClose: () => void;
  onSaved?: (updated: { id: string; title: string; status: DocumentStatus }) => void;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState<DocumentStatus>("DRAFT");
  const [tags, setTags] = useState<string[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loaded = documentId !== null && loadedId === documentId;

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    void fetch("/api/v1/categories")
      .then((response) => response.json())
      .then((payload: { data?: CategoryOption[] }) => setCategories(payload.data ?? []))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    if (!documentId) {
      return;
    }
    let cancelled = false;
    void fetch(`/api/v1/documents/${documentId}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((payload: { data?: ManagedDocumentDetail; error?: { message: string } }) => {
        if (cancelled) {
          return;
        }
        const document = payload.data;
        if (!document) {
          setError(payload.error?.message ?? "Dokument se nepodařilo načíst.");
          setLoadedId(documentId);
          return;
        }
        setTitle(document.title);
        setDescription(document.description ?? "");
        setCategoryId(document.categoryId ?? "");
        setStatus(document.status);
        setTags(document.tags.map((row) => row.tag.name));
        setGroupIds(document.groupIds);
        setError(null);
        setLoadedId(documentId);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Dokument se nepodařilo načíst.");
          setLoadedId(documentId);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [documentId]);

  async function save() {
    if (!documentId) {
      return;
    }
    if (status === "PUBLISHED" && !canPublish) {
      setError("K publikování dokumentu nemáte oprávnění.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/documents/${documentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          categoryId: categoryId || null,
          status,
          tags,
          groupIds,
        }),
      });
      let payload: { data?: { title?: string; status?: DocumentStatus }; error?: { message?: string; details?: Array<{ issue: string }> } } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        // Nevalidní JSON
      }
      if (!response.ok) {
        const issue = payload.error?.details?.[0]?.issue;
        setError(
          issue === "max_tags"
            ? "Na dokument lze přiřadit nejvýše 5 štítků."
            : (payload.error?.message ?? "Uložení se nezdařilo."),
        );
        return;
      }
      onSaved?.({
        id: documentId,
        title: payload.data?.title ?? title,
        status: payload.data?.status ?? status,
      });
      setLoadedId(null);
      onClose();
      // Počkáme na dokončení zavírací animace Base UI Sheetu (~200 ms), než spustíme RSC refresh,
      // aby nikdy nezůstal viset backdrop nebo scroll lock.
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = setTimeout(() => {
        startTransition(() => {
          router.refresh();
        });
      }, 240);
    } catch {
      setError("Spojení se serverem při ukládání selhalo. Zkuste to znovu.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet
      open={documentId !== null}
      onOpenChange={(open) => {
        if (!open && !pending) {
          setLoadedId(null);
          onClose();
        }
      }}
    >
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Upravit dokument</SheetTitle>
          <SheetDescription>Název, popis, kategorie, stav, štítky a cílení skupin.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-4">
          {!loaded ? <p className="text-[length:14px] text-[var(--text-muted)]">Načítám dokument…</p> : null}
          {loaded ? (
            <>
              <label className="flex flex-col gap-1 text-[length:14px] font-medium">
                Název
                <Input value={title} onChange={(event) => setTitle(event.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-[length:14px] font-medium">
                Popis
                <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-[length:14px] font-medium">
                Kategorie (volitelné)
                <select
                  className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[var(--text-primary)]"
                  value={categoryId}
                  onChange={(event) => setCategoryId(event.target.value)}
                >
                  <option value="">Bez kategorie</option>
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
                  onChange={(event) => setStatus(event.target.value as DocumentStatus)}
                >
                  <option value="DRAFT">Koncept</option>
                  {canPublish || status === "PUBLISHED" ? <option value="PUBLISHED">Publikováno</option> : null}
                  <option value="ARCHIVED">Archivováno</option>
                </select>
                <span className="text-[length:12px] font-normal leading-4 text-[var(--text-muted)]">{STATUS_HELP}</span>
              </label>
              <TagPicker value={tags} onChange={setTags} />
              <AudienceMatrixPicker value={groupIds} onChange={setGroupIds} />
            </>
          ) : null}
          {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
        </div>
        <SheetFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => {
              setLoadedId(null);
              onClose();
            }}
          >
            Zrušit
          </Button>
          <Button type="button" disabled={pending || !loaded} onClick={() => void save()}>
            {pending ? "Ukládám…" : "Uložit"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
