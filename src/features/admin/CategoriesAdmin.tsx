"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CATEGORY_COLOR_LABELS,
  CATEGORY_COLOR_TOKENS,
  categoryColorClass,
} from "@/lib/editor-modules";
import { slugifyTitle } from "@/lib/slug";
import { UNCATEGORIZED_CATEGORY_VALUE } from "@/lib/content-query";
import type { ManagedCategoryRow } from "@/features/taxonomy/category-service";

export function CategoriesAdmin({ categories }: { categories: ManagedCategoryRow[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [colorToken, setColorToken] = useState("primary");
  const [sortOrder, setSortOrder] = useState("100");
  const [edit, setEdit] = useState<ManagedCategoryRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ManagedCategoryRow | null>(null);
  const [moveToCategoryId, setMoveToCategoryId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const slugPreview = useMemo(() => slugifyTitle(name), [name]);
  const moveOptions = categories.filter((category) => category.id !== deleteTarget?.id);

  async function readError(response: Response, fallback: string) {
    const body = (await response.json()) as { error?: { message: string } };
    return body.error?.message ?? fallback;
  }

  async function createCategory() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description,
          colorToken,
          sortOrder: Number(sortOrder),
        }),
      });
      if (!response.ok) {
        setError(await readError(response, "Kategorii se nepodařilo založit."));
        return;
      }
      setName("");
      setDescription("");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function saveEdit() {
    if (!edit) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/categories/${edit.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: edit.name,
          description: edit.description,
          colorToken: edit.colorToken,
          sortOrder: edit.sortOrder,
        }),
      });
      if (!response.ok) {
        setError(await readError(response, "Kategorii se nepodařilo uložit."));
        return;
      }
      setEdit(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const linked = deleteTarget.articleCount + deleteTarget.documentCount;
      const response = await fetch(`/api/v1/categories/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(linked > 0 ? { moveToCategoryId } : {}),
      });
      if (!response.ok) {
        setError(await readError(response, "Kategorii se nepodařilo smazat."));
        return;
      }
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void createCategory();
        }}
      >
        <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">Nová kategorie</p>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-[length:14px]">
            Název *
            <Input value={name} onChange={(event) => setName(event.target.value)} required />
          </label>
          <label className="flex flex-col gap-1 text-[length:14px]">
            Pořadí
            <Input value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-[length:14px]">
          Popis
          <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-[length:14px]">
          Barva
          <select
            className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
            value={colorToken}
            onChange={(event) => setColorToken(event.target.value)}
          >
            {CATEGORY_COLOR_TOKENS.map((token) => (
              <option key={token} value={token}>
                {CATEGORY_COLOR_LABELS[token]}
              </option>
            ))}
          </select>
        </label>
        <p className="text-[length:12px] text-[var(--text-muted)]">Náhled slugu: {name.trim() ? slugPreview : "zadejte název"}</p>
        <Button type="submit" disabled={pending || !name.trim()}>
          Vytvořit kategorii
        </Button>
      </form>

      {categories.length === 0 ? (
        <p className="text-[length:14px] text-[var(--text-muted)]">Zatím nejsou založené žádné kategorie.</p>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
          <table className="w-full text-left text-[length:14px]">
            <thead className="bg-[var(--surface-muted)]">
              <tr>
                <th className="px-3 py-2">Název</th>
                <th className="px-3 py-2">Slug</th>
                <th className="px-3 py-2">Aktuality</th>
                <th className="px-3 py-2">Dokumenty</th>
                <th className="px-3 py-2">Pořadí</th>
                <th className="px-3 py-2">Akce</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category.id} className="border-t border-[var(--border)]">
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-2">
                      <span className={`size-3 rounded-full ${categoryColorClass(category.colorToken)}`} aria-hidden />
                      {category.name}
                    </span>
                  </td>
                  <td className="px-3 py-2">{category.slug}</td>
                  <td className="px-3 py-2">{category.articleCount}</td>
                  <td className="px-3 py-2">{category.documentCount}</td>
                  <td className="px-3 py-2">{category.sortOrder}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => setEdit(category)}>
                        Přejmenovat
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          setDeleteTarget(category);
                          setMoveToCategoryId(
                            categories.find((item) => item.id !== category.id)?.id ?? UNCATEGORIZED_CATEGORY_VALUE,
                          );
                        }}
                      >
                        Smazat
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {edit ? (
        <form
          className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saveEdit();
          }}
        >
          <p className="text-[length:14px] font-semibold">Upravit kategorii</p>
          <Input value={edit.name} onChange={(event) => setEdit({ ...edit, name: event.target.value })} />
          <Textarea
            value={edit.description ?? ""}
            onChange={(event) => setEdit({ ...edit, description: event.target.value })}
          />
          <select
            className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
            value={edit.colorToken}
            onChange={(event) => setEdit({ ...edit, colorToken: event.target.value })}
          >
            {CATEGORY_COLOR_TOKENS.map((token) => (
              <option key={token} value={token}>
                {CATEGORY_COLOR_LABELS[token]}
              </option>
            ))}
          </select>
          <Input
            value={String(edit.sortOrder)}
            onChange={(event) => setEdit({ ...edit, sortOrder: Number(event.target.value) || 0 })}
          />
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              Uložit
            </Button>
            <Button type="button" variant="outline" onClick={() => setEdit(null)}>
              Zrušit
            </Button>
          </div>
        </form>
      ) : null}

      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => (!open ? setDeleteTarget(null) : undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Smazat kategorii</DialogTitle>
            <DialogDescription>
              {deleteTarget && deleteTarget.articleCount + deleteTarget.documentCount > 0
                ? `Kategorie ${deleteTarget.name} má ${deleteTarget.articleCount} aktualit a ${deleteTarget.documentCount} dokumentů. Před smazáním přesuňte obsah do jiné kategorie.`
                : `Kategorie ${deleteTarget?.name ?? ""} bude smazána.`}
            </DialogDescription>
          </DialogHeader>
          {deleteTarget && deleteTarget.articleCount + deleteTarget.documentCount > 0 ? (
            <label className="flex flex-col gap-1 text-[length:14px]">
              Přesunout obsah do
              <select
                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
                value={moveToCategoryId}
                onChange={(event) => setMoveToCategoryId(event.target.value)}
              >
                <option value={UNCATEGORIZED_CATEGORY_VALUE}>Bez kategorie (odebrat zařazení)</option>
                {moveOptions.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              Zrušit
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={
                pending ||
                Boolean(
                  deleteTarget &&
                    deleteTarget.articleCount + deleteTarget.documentCount > 0 &&
                    !moveToCategoryId,
                )
              }
              onClick={() => void confirmDelete()}
            >
              Smazat kategorii
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
