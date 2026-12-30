"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { ContentStatusBadge } from "@/features/admin/ContentStatusBadge";
import { ManageLifecycleDates } from "@/features/admin/ManageLifecycleDates";

export type ManageBulkItem = {
  id: string;
  title: string;
  meta: string;
  href?: string;
  downloadHref?: string;
  status?: string;
  deleted?: boolean;
  mandatoryLabel?: string;
  createdAt?: string;
  publishedAt?: string | null;
  archivedAt?: string | null;
  deletedAt?: string | null;
  depth?: number;
  childCount?: number;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  isHub?: boolean;
};

export type PageReparentOption = {
  id: string;
  title: string;
};

function affectedChildLabel(count: number): string {
  if (count === 1) {
    return "podstránku";
  }
  if (count >= 2 && count <= 4) {
    return "podstránky";
  }
  return "podstránek";
}

function bulkSelectionHeading(module: "articles" | "documents" | "pages", count: number): string {
  if (module === "articles") {
    if (count === 1) {
      return "Hromadné akce (vybrán 1 článek)";
    }
    if (count >= 2 && count <= 4) {
      return `Hromadné akce (vybrány ${count} články)`;
    }
    return `Hromadné akce (vybráno ${count} článků)`;
  }
  if (module === "pages") {
    if (count === 1) {
      return "Hromadné akce (vybrána 1 stránka)";
    }
    if (count >= 2 && count <= 4) {
      return `Hromadné akce (vybrány ${count} stránky)`;
    }
    return `Hromadné akce (vybráno ${count} stránek)`;
  }
  if (count === 1) {
    return "Hromadné akce (vybrán 1 dokument)";
  }
  if (count >= 2 && count <= 4) {
    return `Hromadné akce (vybrány ${count} dokumenty)`;
  }
  return `Hromadné akce (vybráno ${count} dokumentů)`;
}

export function ManageBulkBoard({
  module,
  entityType,
  trash,
  items,
  canEdit,
  canDelete,
  canPublish = false,
  canExport = false,
  isAdmin,
  reparentOptions = [],
}: {
  module: "articles" | "documents" | "pages";
  entityType: "ARTICLE" | "DOCUMENT" | "PAGE";
  trash: boolean;
  items: ManageBulkItem[];
  canEdit: boolean;
  canDelete: boolean;
  canPublish?: boolean;
  canExport?: boolean;
  isAdmin: boolean;
  reparentOptions?: PageReparentOption[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [tag, setTag] = useState("");
  const [pending, setPending] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [purgeIds, setPurgeIds] = useState<string[] | null>(null);
  const [trashPrompt, setTrashPrompt] = useState<{ ids: string[]; childCount: number } | null>(null);
  const [childrenAction, setChildrenAction] = useState<"detach" | "reparent">("detach");
  const [reparentToId, setReparentToId] = useState("");

  const allSelected = items.length > 0 && selected.length === items.length;
  const selectedCount = selected.length;
  const bulkUrl =
    module === "articles" ? "/api/v1/articles/bulk" : module === "pages" ? "/api/v1/pages/bulk" : "/api/v1/documents/bulk";

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  async function runBulk(action: "publish" | "archive" | "trash" | "restore" | "addTag" | "removeTag") {
    if (selected.length === 0) {
      return;
    }
    setPending(true);
    setSummary(null);
    try {
      const response = await fetch(bulkUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selected, action, tag }),
      });
      const payload = (await response.json()) as {
        data?: { updated: number; skipped: number; errors: Array<{ id: string; issue: string }> };
        error?: { message: string };
      };
      if (!response.ok || !payload.data) {
        setSummary(payload.error?.message ?? "Hromadná akce se nezdařila.");
        return;
      }
      const skippedTags = payload.data.errors.filter((item) => item.issue === "max_tags").length;
      const alreadyPublished = payload.data.errors.filter((item) => item.issue === "already_published").length;
      const detailParts: string[] = [];
      if (skippedTags > 0) {
        detailParts.push(`limit 5 štítků u ${skippedTags} položek`);
      }
      if (alreadyPublished > 0) {
        detailParts.push(`již publikováno: ${alreadyPublished}`);
      }
      setSummary(
        `Upraveno ${payload.data.updated}, přeskočeno ${payload.data.skipped}${
          detailParts.length > 0 ? ` (${detailParts.join(", ")})` : ""
        }.`,
      );
      setSelected([]);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  const exportSelectedHref = useMemo(() => {
    const params = new URLSearchParams();
    if (trash) {
      params.set("kos", "1");
    }
    for (const id of selected) {
      params.append("ids", id);
    }
    return `/api/v1/articles/export?${params.toString()}`;
  }, [selected, trash]);

  async function restoreOne(id: string) {
    setPending(true);
    try {
      await fetch("/api/v1/admin/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType, id, action: "restore" }),
      });
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  function childCountFor(ids: string[]): number {
    return ids.reduce((sum, id) => sum + (items.find((item) => item.id === id)?.childCount ?? 0), 0);
  }

  async function trashPages(ids: string[], action?: "detach" | "reparent", targetId?: string) {
    setPending(true);
    setSummary(null);
    try {
      if (ids.length === 1 && module === "pages") {
        const response = await fetch(`/api/v1/pages/${ids[0]}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            childrenAction: action,
            reparentToId: action === "reparent" ? targetId : null,
          }),
        });
        if (!response.ok) {
          const payload = (await response.json()) as { error?: { message: string } };
          setSummary(payload.error?.message ?? "Přesun do koše se nezdařil.");
          return;
        }
      } else {
        const response = await fetch(bulkUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids, action: "trash" }),
        });
        if (!response.ok) {
          const payload = (await response.json()) as { error?: { message: string } };
          setSummary(payload.error?.message ?? "Přesun do koše se nezdařil.");
          return;
        }
      }
      setTrashPrompt(null);
      setSelected([]);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function trashOne(id: string) {
    const childCount = childCountFor([id]);
    if (module === "pages" && childCount > 0) {
      setChildrenAction("detach");
      setReparentToId(reparentOptions.find((option) => option.id !== id)?.id ?? "");
      setTrashPrompt({ ids: [id], childCount });
      return;
    }
    await trashPages([id], childCount > 0 ? "detach" : undefined);
  }

  async function movePage(id: string, direction: "up" | "down") {
    setPending(true);
    setSummary(null);
    try {
      const response = await fetch("/api/v1/pages/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, direction }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message: string } };
        setSummary(payload.error?.message ?? "Pořadí se nepodařilo změnit.");
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function changePageStatus(id: string, status: "DRAFT" | "PUBLISHED" | "ARCHIVED") {
    if (status === "PUBLISHED" && !canPublish) {
      setSummary("K publikování stránky nemáte oprávnění.");
      return;
    }
    setPending(true);
    setSummary(null);
    try {
      const response = await fetch(`/api/v1/pages/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message: string } };
        setSummary(payload.error?.message ?? "Změna stavu se nezdařila.");
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function purgeSelected() {
    if (!purgeIds || purgeIds.length === 0) {
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/v1/admin/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body:
          purgeIds.length === 1
            ? JSON.stringify({ entityType, id: purgeIds[0], action: "purge" })
            : JSON.stringify({ entityType, ids: purgeIds, action: "purge" }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message: string } };
        setSummary(payload.error?.message ?? "Trvalé smazání se nezdařilo.");
      } else if (purgeIds.length > 1) {
        const payload = (await response.json()) as { data?: { purged: number; skipped: number } };
        setSummary(`Trvale smazáno ${payload.data?.purged ?? 0}, přeskočeno ${payload.data?.skipped ?? 0}.`);
        setSelected([]);
      }
      setPurgeIds(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  if (items.length === 0) {
    return (
      <EmptyState
        title={trash ? "Koš je prázdný" : "Žádné položky"}
        description={trash ? "V koši teď nic není." : "Zatím tu nejsou žádné položky ke správě."}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {selectedCount > 0 ? (
        <div className="sticky top-[calc(var(--topbar-height)+8px)] z-10 flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-3">
          <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">
            {bulkSelectionHeading(module, selectedCount)}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {!trash && canPublish && (module === "articles" || module === "pages") ? (
              <Button type="button" size="sm" variant="default" disabled={pending} onClick={() => void runBulk("publish")}>
                Publikovat
              </Button>
            ) : null}
            {!trash && canEdit ? (
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void runBulk("archive")}>
                Archivovat
              </Button>
            ) : null}
            {!trash && canDelete ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  const childCount = childCountFor(selected);
                  if (module === "pages" && childCount > 0) {
                    setChildrenAction("detach");
                    setTrashPrompt({ ids: selected, childCount });
                    return;
                  }
                  void runBulk("trash");
                }}
              >
                Přesunout do koše
              </Button>
            ) : null}
            {trash && canDelete ? (
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void runBulk("restore")}>
                Obnovit
              </Button>
            ) : null}
            {trash && isAdmin ? (
              <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => setPurgeIds(selected)}>
                Trvale smazat
              </Button>
            ) : null}
            {module === "articles" && canExport ? (
              <a
                href={exportSelectedHref}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Exportovat do CSV
              </a>
            ) : null}
            {!trash && canEdit && module !== "pages" ? (
              <>
                <Input
                  value={tag}
                  onChange={(event) => setTag(event.target.value)}
                  placeholder="Štítek"
                  className="w-40"
                />
                <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void runBulk("addTag")}>
                  Přidat štítek
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void runBulk("removeTag")}>
                  Odebrat štítek
                </Button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
      {summary ? <p className="text-[length:14px] text-[var(--text-muted)]">{summary}</p> : null}
      <label className="flex items-center gap-2 text-[length:14px]">
        <Checkbox
          checked={allSelected}
          onChange={(event) => setSelected(event.target.checked ? items.map((item) => item.id) : [])}
        />
        Vybrat vše na stránce
      </label>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex min-w-0 flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] px-4 py-3 sm:flex-row sm:items-start"
            style={item.depth ? { marginLeft: `${Math.min(item.depth, 6) * 16}px` } : undefined}
          >
            <Checkbox
              checked={selectedSet.has(item.id)}
              onChange={(event) =>
                setSelected((current) =>
                  event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id),
                )
              }
            />
            <div className="min-w-0 flex-1">
              {item.href && !trash ? (
                <Link href={item.href} className="font-semibold text-[var(--text-primary)] hover:underline">
                  {item.title}
                </Link>
              ) : (
                <p className="font-semibold text-[var(--text-primary)]">{item.title}</p>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {item.status ? <ContentStatusBadge status={item.status} deleted={item.deleted === true || trash} /> : null}
                {item.isHub ? (
                  <span className="inline-flex h-6 items-center rounded-full bg-[var(--surface-muted)] px-2 text-[length:12px] font-semibold leading-4 text-[var(--text-primary)]">
                    Rozcestník
                  </span>
                ) : null}
                {item.mandatoryLabel ? (
                  <span className="inline-flex h-6 items-center rounded-full bg-[var(--status-warning-bg)] px-2 text-[length:12px] font-semibold leading-4 text-[var(--status-warning)]">
                    {item.mandatoryLabel}
                  </span>
                ) : null}
              </div>
              <p className="truncate text-[length:12px] text-[var(--text-muted)]">{item.meta}</p>
              {item.createdAt ? (
                <ManageLifecycleDates
                  createdAt={item.createdAt}
                  publishedAt={item.publishedAt}
                  archivedAt={item.archivedAt}
                  deletedAt={item.deletedAt}
                  trash={trash}
                />
              ) : null}
              {item.downloadHref && !trash ? (
                <a
                  href={item.downloadHref}
                  className="text-[length:14px] text-[var(--brand-primary)] underline-offset-4 hover:underline"
                >
                  Stáhnout náhled
                </a>
              ) : null}
            </div>
            {trash ? (
              <div className="flex shrink-0 flex-wrap gap-2">
                {canDelete ? (
                  <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void restoreOne(item.id)}>
                    Obnovit
                  </Button>
                ) : null}
                {isAdmin ? (
                  <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => setPurgeIds([item.id])}>
                    Trvale smazat
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="flex shrink-0 flex-wrap gap-2">
                {module === "pages" && canEdit && !trash ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending || item.canMoveUp !== true}
                      onClick={() => void movePage(item.id, "up")}
                    >
                      ↑ Nahoru
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending || item.canMoveDown !== true}
                      onClick={() => void movePage(item.id, "down")}
                    >
                      ↓ Dolů
                    </Button>
                  </>
                ) : null}
                {item.href && canEdit ? (
                  <Link
                    href={item.href}
                    className="inline-flex h-7 items-center rounded-[var(--radius)] border border-[var(--border)] px-2.5 text-[length:13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
                  >
                    Upravit
                  </Link>
                ) : null}
                {module === "pages" && canEdit ? (
                  <>
                    {canPublish ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pending || item.status === "PUBLISHED"}
                        onClick={() => void changePageStatus(item.id, "PUBLISHED")}
                      >
                        Publikovat
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending || item.status === "DRAFT"}
                      onClick={() => void changePageStatus(item.id, "DRAFT")}
                    >
                      Koncept
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending || item.status === "ARCHIVED"}
                      onClick={() => void changePageStatus(item.id, "ARCHIVED")}
                    >
                      Archivovat
                    </Button>
                  </>
                ) : null}
                {canDelete ? (
                  <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void trashOne(item.id)}>
                    Do koše
                  </Button>
                ) : null}
              </div>
            )}
          </li>
        ))}
      </ul>
      <Dialog open={trashPrompt !== null} onOpenChange={(open) => (!open ? setTrashPrompt(null) : undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rozcestník má podstránky</DialogTitle>
            <DialogDescription>
              Přesun do koše ovlivní {trashPrompt?.childCount ?? 0}{" "}
              {affectedChildLabel(trashPrompt?.childCount ?? 0)}. Zvolte, zda je uvolnit jako
              samostatné stránky, nebo přeřadit pod jiný rozcestník.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <label className="flex items-center gap-2 text-[length:14px] text-[var(--text-primary)]">
              <input
                type="radio"
                name="children-action"
                checked={childrenAction === "detach"}
                onChange={() => setChildrenAction("detach")}
              />
              Uvolnit podstránky jako samostatné
            </label>
            <label className="flex items-center gap-2 text-[length:14px] text-[var(--text-primary)]">
              <input
                type="radio"
                name="children-action"
                checked={childrenAction === "reparent"}
                onChange={() => setChildrenAction("reparent")}
              />
              Přeřadit pod jiný rozcestník
            </label>
            {childrenAction === "reparent" ? (
              <select
                className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
                value={reparentToId}
                onChange={(event) => setReparentToId(event.target.value)}
                aria-label="Cílový rozcestník"
              >
                <option value="">Vyberte rozcestník</option>
                {reparentOptions
                  .filter((option) => !trashPrompt?.ids.includes(option.id))
                  .map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.title}
                    </option>
                  ))}
              </select>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setTrashPrompt(null)}>
              Zrušit
            </Button>
            <Button
              type="button"
              disabled={pending || (childrenAction === "reparent" && !reparentToId)}
              onClick={() => {
                if (!trashPrompt) {
                  return;
                }
                if (trashPrompt.ids.length === 1) {
                  void trashPages(trashPrompt.ids, childrenAction, reparentToId);
                  return;
                }
                void trashPages(trashPrompt.ids, "detach");
              }}
            >
              Přesunout do koše
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={purgeIds !== null} onOpenChange={(open) => (!open ? setPurgeIds(null) : undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {purgeIds && purgeIds.length > 1 ? `Trvale smazat ${purgeIds.length} položek?` : "Trvale smazat položku?"}
            </DialogTitle>
            <DialogDescription>
              {purgeIds && purgeIds.length > 1
                ? `Tato akce je nevratná. Vybraných ${purgeIds.length} položek zmizí z koše včetně vazeb a souborů v úložišti.`
                : "Tato akce je nevratná. Položka zmizí z koše včetně vazeb a souboru v úložišti."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPurgeIds(null)}>
              Zrušit
            </Button>
            <Button type="button" variant="destructive" disabled={pending} onClick={() => void purgeSelected()}>
              Trvale smazat
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
