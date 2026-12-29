"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { normalizeTagSlug } from "@/lib/tags";
import { formatPragueDateTime } from "@/lib/prague-time";

type TagRow = {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  _count: { articles: number; documents: number };
};

export function TagsAdmin({
  tags,
  canCreate = true,
  canManage = true,
}: {
  tags: TagRow[];
  canCreate?: boolean;
  canManage?: boolean;
}) {
  const router = useRouter();
  const [createName, setCreateName] = useState("");
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [sourceTagId, setSourceTagId] = useState(tags[0]?.id ?? "");
  const [targetTagId, setTargetTagId] = useState(tags[1]?.id ?? tags[0]?.id ?? "");
  const [deleteTag, setDeleteTag] = useState<TagRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const createSlug = useMemo(() => normalizeTagSlug(createName), [createName]);
  const renameSlug = useMemo(() => normalizeTagSlug(renameName), [renameName]);
  const renameTarget = tags.find((tag) => tag.id === renameId) ?? null;

  async function readError(response: Response, fallback: string) {
    const body = (await response.json()) as { error?: { message: string } };
    return body.error?.message ?? fallback;
  }

  async function createTag() {
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/v1/tags", {
        cache: "no-store",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: createName }),
      });
      if (!response.ok) {
        setError(await readError(response, "Štítek se nepodařilo založit."));
        return;
      }
      setCreateName("");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function renameTag() {
    if (!renameId) {
      return;
    }
    setError(null);
    setPending(true);
    try {
      const response = await fetch(`/api/v1/tags/${renameId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: renameName }),
      });
      if (!response.ok) {
        setError(await readError(response, "Štítek se nepodařilo přejmenovat."));
        return;
      }
      setRenameId(null);
      setRenameName("");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function merge() {
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/v1/tags/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceTagId, targetTagId }),
      });
      if (!response.ok) {
        setError(await readError(response, "Štítky se nepodařilo sloučit."));
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTag) {
      return;
    }
    setError(null);
    setPending(true);
    try {
      const response = await fetch(`/api/v1/tags/${deleteTag.id}`, { method: "DELETE" });
      if (!response.ok) {
        setError(await readError(response, "Štítek se nepodařilo smazat."));
        return;
      }
      setDeleteTag(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {canCreate ? (
      <form
        className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void createTag();
        }}
      >
        <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">Nový štítek</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-[length:14px]">
            Název
            <Input value={createName} onChange={(event) => setCreateName(event.target.value)} />
          </label>
          <Button type="submit" disabled={pending || createName.trim().length === 0 || !createSlug}>
            Vytvořit
          </Button>
        </div>
        <p className="text-[length:12px] text-[var(--text-muted)]">
          Náhled slugu: {createSlug || "zadejte název"}
        </p>
      </form>
      ) : null}

      {tags.length === 0 ? (
        <p className="text-[length:14px] text-[var(--text-muted)]">Zatím nejsou založené žádné globální štítky.</p>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
          <table className="w-full text-left text-[length:14px]">
            <thead className="bg-[var(--surface-muted)]">
              <tr>
                <th className="px-3 py-2">Název</th>
                <th className="px-3 py-2">Slug</th>
                <th className="px-3 py-2">Aktuality</th>
                <th className="px-3 py-2">Dokumenty</th>
                <th className="px-3 py-2">Vytvořeno</th>
                <th className="px-3 py-2">Akce</th>
              </tr>
            </thead>
            <tbody>
              {tags.map((tag) => (
                <tr key={tag.id} className="border-t border-[var(--border)]">
                  <td className="px-3 py-2">{tag.name}</td>
                  <td className="px-3 py-2">{tag.slug}</td>
                  <td className="px-3 py-2">{tag._count.articles}</td>
                  <td className="px-3 py-2">{tag._count.documents}</td>
                  <td className="px-3 py-2">{formatPragueDateTime(new Date(tag.createdAt))}</td>
                  <td className="px-3 py-2">
                    {canManage ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRenameId(tag.id);
                          setRenameName(tag.name);
                        }}
                      >
                        Přejmenovat
                      </Button>
                      <Button type="button" size="sm" variant="destructive" onClick={() => setDeleteTag(tag)}>
                        Smazat
                      </Button>
                    </div>
                    ) : (
                      <span className="text-[var(--text-muted)]">Jen přehled</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {renameTarget ? (
        <form
          className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void renameTag();
          }}
        >
          <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">
            Přejmenovat štítek {renameTarget.name}
          </p>
          <Input value={renameName} onChange={(event) => setRenameName(event.target.value)} />
          <p className="text-[length:12px] text-[var(--text-muted)]">Nový slug: {renameSlug || "—"}</p>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending || !renameSlug}>
              Uložit název
            </Button>
            <Button type="button" variant="outline" onClick={() => setRenameId(null)}>
              Zrušit
            </Button>
          </div>
        </form>
      ) : null}

      {canManage && tags.length >= 2 ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[length:14px]">
            Sloučit štítek
            <select
              className="h-8 rounded-lg border border-[var(--border)] px-2"
              value={sourceTagId}
              onChange={(event) => setSourceTagId(event.target.value)}
            >
              {tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[length:14px]">
            do štítku
            <select
              className="h-8 rounded-lg border border-[var(--border)] px-2"
              value={targetTagId}
              onChange={(event) => setTargetTagId(event.target.value)}
            >
              {tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
            </select>
          </label>
          <Button type="button" disabled={pending} onClick={() => void merge()}>
            Sloučit
          </Button>
        </div>
      ) : null}

      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}

      <Dialog open={Boolean(deleteTag)} onOpenChange={(open) => (!open ? setDeleteTag(null) : undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Smazat štítek</DialogTitle>
            <DialogDescription>
              Štítek {deleteTag?.name} se odebere z {deleteTag?._count.articles ?? 0} aktualit a{" "}
              {deleteTag?._count.documents ?? 0} dokumentů. Samotný obsah zůstane zachovaný.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTag(null)}>
              Zrušit
            </Button>
            <Button type="button" variant="destructive" disabled={pending} onClick={() => void confirmDelete()}>
              Smazat štítek
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
