"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  FileText,
  FolderTree,
  Lock,
} from "lucide-react";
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
import { UNCATEGORIZED_CATEGORY_VALUE } from "@/lib/content-query";

const PAGES_COLLAPSED_STORAGE_KEY = "intraweb-manage-pages-collapsed-v1";
const PAGES_COLLAPSED_EVENT = "intraweb-manage-pages-collapsed-change";

function parseCollapsedIds(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function subscribeCollapsed(onStoreChange: () => void): () => void {
  window.addEventListener(PAGES_COLLAPSED_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(PAGES_COLLAPSED_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function getCollapsedSnapshot(): string {
  try {
    return localStorage.getItem(PAGES_COLLAPSED_STORAGE_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

function writeCollapsedIds(ids: string[]): void {
  try {
    localStorage.setItem(PAGES_COLLAPSED_STORAGE_KEY, JSON.stringify(ids));
    window.dispatchEvent(new Event(PAGES_COLLAPSED_EVENT));
  } catch {
    // Úložiště prohlížeče není povinné.
  }
}

export type ManageBulkItem = {
  id: string;
  itemEntityType?: "ARTICLE" | "DOCUMENT" | "PAGE" | "POLL";
  isPoll?: boolean;
  pollBadges?: string[];
  canClosePoll?: boolean;
  pollExportHref?: string;
  editLabel?: string;
  parentId?: string | null;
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
  visibleChildCount?: number;
  sortOrder?: number;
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

function subpageCountLabel(count: number): string {
  if (count === 1) {
    return "1 podstránka";
  }
  if (count >= 2 && count <= 4) {
    return `${count} podstránky`;
  }
  return `${count} podstránek`;
}

function isPageHubItem(item: ManageBulkItem): boolean {
  return item.isHub === true || (item.childCount ?? 0) > 0 || (item.visibleChildCount ?? 0) > 0;
}

function bulkSelectionHeading(
  module: "articles" | "documents" | "pages",
  count: number,
  includesPolls: boolean,
): string {
  if (module === "articles") {
    if (includesPolls) {
      if (count === 1) {
        return "Hromadné akce (vybrána 1 položka)";
      }
      if (count >= 2 && count <= 4) {
        return `Hromadné akce (vybrány ${count} položky)`;
      }
      return `Hromadné akce (vybráno ${count} položek)`;
    }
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
  searchQuery = "",
  items,
  categories = [],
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
  searchQuery?: string;
  items: ManageBulkItem[];
  categories?: Array<{ id: string; name: string }>;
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
  const [categoryId, setCategoryId] = useState("");
  const [pending, setPending] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [purgeIds, setPurgeIds] = useState<string[] | null>(null);
  const [trashPrompt, setTrashPrompt] = useState<{ ids: string[]; childCount: number } | null>(null);
  const [childrenAction, setChildrenAction] = useState<"detach" | "reparent">("detach");
  const [reparentToId, setReparentToId] = useState("");
  const [sessionCollapsed, setSessionCollapsed] = useState<string[] | null>(null);
  const [searchCollapsedByQuery, setSearchCollapsedByQuery] = useState<Record<string, string[]>>({});

  const storedCollapsedRaw = useSyncExternalStore(subscribeCollapsed, getCollapsedSnapshot, () => "[]");
  const isPagesTree = module === "pages" && !trash;
  const normalizedSearch = searchQuery.trim();
  const hasActiveSearch = isPagesTree && normalizedSearch.length > 0;

  const collapsibleIds = useMemo(
    () => (isPagesTree ? items.filter((item) => (item.visibleChildCount ?? 0) > 0).map((item) => item.id) : []),
    [isPagesTree, items],
  );

  const effectiveCollapsedSet = useMemo(() => {
    if (!isPagesTree) {
      return new Set<string>();
    }
    if (hasActiveSearch) {
      // Při aktivním vyhledávání jsou větve se shodou automaticky rozbalené,
      // pokud si uživatel větev v rámci daného dotazu ručně nesbalí.
      return new Set(searchCollapsedByQuery[normalizedSearch] ?? []);
    }
    return new Set(sessionCollapsed ?? parseCollapsedIds(storedCollapsedRaw));
  }, [hasActiveSearch, isPagesTree, normalizedSearch, searchCollapsedByQuery, sessionCollapsed, storedCollapsedRaw]);

  const visibleItems = useMemo(() => {
    if (!isPagesTree || effectiveCollapsedSet.size === 0) {
      return items;
    }
    const parentById = new Map(items.map((item) => [item.id, item.parentId ?? null]));
    return items.filter((item) => {
      let ancestor = item.parentId ?? null;
      const seen = new Set<string>([item.id]);
      while (ancestor && !seen.has(ancestor)) {
        if (effectiveCollapsedSet.has(ancestor)) {
          return false;
        }
        seen.add(ancestor);
        ancestor = parentById.get(ancestor) ?? null;
      }
      return true;
    });
  }, [effectiveCollapsedSet, isPagesTree, items]);

  function updateCollapsedIds(next: string[]) {
    const unique = [...new Set(next)];
    if (hasActiveSearch) {
      setSearchCollapsedByQuery((current) => ({ ...current, [normalizedSearch]: unique }));
      return;
    }
    setSessionCollapsed(unique);
    writeCollapsedIds(unique);
  }

  function toggleCollapsed(id: string) {
    if (effectiveCollapsedSet.has(id)) {
      updateCollapsedIds([...effectiveCollapsedSet].filter((itemId) => itemId !== id));
    } else {
      updateCollapsedIds([...effectiveCollapsedSet, id]);
    }
  }

  function expandAll() {
    updateCollapsedIds([]);
  }

  function collapseAll() {
    updateCollapsedIds(collapsibleIds);
  }

  const allExpanded = collapsibleIds.every((id) => !effectiveCollapsedSet.has(id));
  const allCollapsed = collapsibleIds.length > 0 && collapsibleIds.every((id) => effectiveCollapsedSet.has(id));

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedIncludesPolls = useMemo(
    () => items.some((item) => item.isPoll === true && selectedSet.has(item.id)),
    [items, selectedSet],
  );
  const allSelected = visibleItems.length > 0 && visibleItems.every((item) => selectedSet.has(item.id));
  const selectedCount = selected.length;
  const bulkUrl =
    module === "articles" ? "/api/v1/articles/bulk" : module === "pages" ? "/api/v1/pages/bulk" : "/api/v1/documents/bulk";

  async function runBulk(
    action: "publish" | "archive" | "trash" | "restore" | "addTag" | "removeTag" | "setCategory",
  ) {
    if (selected.length === 0) {
      return;
    }
    if (action === "setCategory" && !categoryId) {
      setSummary("Vyberte cílovou kategorii.");
      return;
    }
    setPending(true);
    setSummary(null);
    try {
      const response = await fetch(bulkUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: selected,
          action,
          tag,
          categoryId:
            action === "setCategory"
              ? categoryId === UNCATEGORIZED_CATEGORY_VALUE
                ? null
                : categoryId
              : undefined,
        }),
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
      const alreadyInCategory = payload.data.errors.filter((item) => item.issue === "already_in_category").length;
      const detailParts: string[] = [];
      if (skippedTags > 0) {
        detailParts.push(`limit 5 štítků u ${skippedTags} položek`);
      }
      if (alreadyPublished > 0) {
        detailParts.push(`již publikováno: ${alreadyPublished}`);
      }
      if (alreadyInCategory > 0) {
        detailParts.push(`již v kategorii: ${alreadyInCategory}`);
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
      const matched = items.find((item) => item.id === id);
      if (matched?.isPoll) {
        continue;
      }
      params.append("ids", id);
    }
    return `/api/v1/articles/export?${params.toString()}`;
  }, [items, selected, trash]);

  const selectedArticleCount = useMemo(
    () => selected.filter((id) => !items.find((item) => item.id === id)?.isPoll).length,
    [items, selected],
  );

  async function restoreOne(id: string) {
    const targetEntityType = items.find((item) => item.id === id)?.itemEntityType ?? entityType;
    setPending(true);
    try {
      await fetch("/api/v1/admin/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: targetEntityType, id, action: "restore" }),
      });
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function closePollNow(id: string) {
    setPending(true);
    setSummary(null);
    try {
      const response = await fetch(`/api/v1/polls/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ closeNow: true }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message: string } };
        setSummary(payload.error?.message ?? "Anketu se nepodařilo ukončit.");
        return;
      }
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
      const grouped = new Map<string, string[]>();
      for (const id of purgeIds) {
        const type = items.find((item) => item.id === id)?.itemEntityType ?? entityType;
        const list = grouped.get(type) ?? [];
        list.push(id);
        grouped.set(type, list);
      }
      let totalPurged = 0;
      let totalSkipped = 0;
      let errorMessage: string | null = null;
      for (const [groupEntityType, groupIds] of grouped.entries()) {
        const response = await fetch("/api/v1/admin/trash", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body:
            groupIds.length === 1
              ? JSON.stringify({ entityType: groupEntityType, id: groupIds[0], action: "purge" })
              : JSON.stringify({ entityType: groupEntityType, ids: groupIds, action: "purge" }),
        });
        if (!response.ok) {
          const payload = (await response.json()) as { error?: { message: string } };
          errorMessage = payload.error?.message ?? "Trvalé smazání se nezdařilo.";
        } else if (groupIds.length > 1) {
          const payload = (await response.json()) as { data?: { purged: number; skipped: number } };
          totalPurged += payload.data?.purged ?? 0;
          totalSkipped += payload.data?.skipped ?? 0;
        } else {
          totalPurged += 1;
        }
      }
      if (errorMessage) {
        setSummary(errorMessage);
      } else if (purgeIds.length > 1) {
        setSummary(`Trvale smazáno ${totalPurged}, přeskočeno ${totalSkipped}.`);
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
            {bulkSelectionHeading(module, selectedCount, selectedIncludesPolls)}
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
            {module === "articles" && canExport && selectedArticleCount > 0 ? (
              <a
                href={exportSelectedHref}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Exportovat články do CSV
              </a>
            ) : null}
            {!trash && canEdit && module === "articles" ? (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Cílová kategorie pro vybrané položky"
                  value={categoryId}
                  disabled={pending}
                  onChange={(event) => setCategoryId(event.target.value)}
                  className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
                >
                  <option value="">Zařadit do kategorie…</option>
                  <option value={UNCATEGORIZED_CATEGORY_VALUE}>Bez kategorie (odebrat)</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending || !categoryId}
                  onClick={() => void runBulk("setCategory")}
                >
                  Změnit kategorii
                </Button>
              </div>
            ) : null}
            {!trash && canEdit && module !== "pages" && selectedArticleCount > 0 ? (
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
      {isPagesTree ? (
        <div
          role="note"
          aria-label="Legenda typů stránek"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[length:13px] text-[var(--text-primary)]"
        >
          <span className="inline-flex items-center gap-2">
            <span
              aria-hidden
              className="inline-flex h-5 items-center rounded-[var(--radius-sm)] border border-[var(--border)] border-l-4 border-l-[var(--brand-accent)] bg-[var(--prose-highlight-accent)] px-1.5 text-[var(--brand-accent)]"
            >
              <FolderTree className="size-3.5" />
            </span>
            <span>
              <strong>Rozcestník</strong> — sekce s podstránkami
            </span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span
              aria-hidden
              className="inline-flex h-5 items-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-raised)] px-1.5 text-[var(--text-muted)] shadow-xs"
            >
              <FileText className="size-3.5" />
            </span>
            <span>
              <strong>Obsah</strong> — běžná obsahová stránka
            </span>
          </span>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-[length:14px]">
          <Checkbox
            checked={allSelected}
            onChange={(event) => setSelected(event.target.checked ? visibleItems.map((item) => item.id) : [])}
          />
          Vybrat vše na stránce
        </label>
        {isPagesTree && collapsibleIds.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" disabled={allExpanded} onClick={expandAll}>
              <ChevronsUpDown className="size-4" aria-hidden />
              Rozbalit vše
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={allCollapsed} onClick={collapseAll}>
              <ChevronsDownUp className="size-4" aria-hidden />
              Sbalit vše
            </Button>
          </div>
        ) : null}
      </div>
      <ul className="flex flex-col gap-2">
        {visibleItems.map((item) => {
          const isHubRow = isPagesTree && isPageHubItem(item);
          const isPollRow = item.isPoll === true;
          const canToggleBranch = isPagesTree && (item.visibleChildCount ?? 0) > 0;
          const isCollapsed = canToggleBranch && effectiveCollapsedSet.has(item.id);
          const isSelected = selectedSet.has(item.id);
          const rowSurfaceClass =
            isHubRow || isPollRow
              ? isSelected
                ? "border border-[var(--brand-primary)] border-l-4 border-l-[var(--brand-accent)] bg-[var(--prose-highlight-accent)] shadow-xs ring-1 ring-[var(--brand-primary)]"
                : "border border-[var(--border)] border-l-4 border-l-[var(--brand-accent)] bg-[var(--prose-highlight-accent)] shadow-xs hover:border-[var(--brand-accent)]"
              : isSelected
                ? "border border-[var(--brand-primary)] bg-[var(--surface-raised)] shadow-xs ring-1 ring-[var(--brand-primary)]"
                : "border border-[var(--border)] bg-[var(--surface-raised)] shadow-xs hover:border-[var(--brand-secondary)]";
          return (
          <li
            key={item.id}
            data-page-kind={isPagesTree ? (isHubRow ? "hub" : "content") : undefined}
            className={`flex min-w-0 flex-col gap-3 rounded-[var(--radius)] px-4 py-3 transition-colors sm:flex-row sm:items-start ${rowSurfaceClass}`}
            style={item.depth ? { marginLeft: `${Math.min(item.depth, 6) * 16}px` } : undefined}
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <div className="mt-0.5 flex shrink-0 items-center gap-1.5">
                {canToggleBranch ? (
                  <button
                    type="button"
                    onClick={() => toggleCollapsed(item.id)}
                    aria-expanded={!isCollapsed}
                    aria-label={isCollapsed ? `Rozbalit podstránky pro ${item.title}` : `Sbalit podstránky pro ${item.title}`}
                    className="inline-flex size-7 items-center justify-center rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="size-4" aria-hidden />
                    ) : (
                      <ChevronDown className="size-4" aria-hidden />
                    )}
                  </button>
                ) : null}
                <Checkbox
                  checked={selectedSet.has(item.id)}
                  onChange={(event) =>
                    setSelected((current) =>
                      event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id),
                    )
                  }
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2">
                  {isPollRow ? (
                    <BarChart3 className="mt-1 size-4 shrink-0 text-[var(--brand-accent)]" aria-hidden />
                  ) : isPagesTree ? (
                    isHubRow ? (
                      <FolderTree className="mt-1 size-4 shrink-0 text-[var(--brand-accent)]" aria-hidden />
                    ) : (
                      <FileText className="mt-1 size-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
                    )
                  ) : null}
                  {item.href && !trash ? (
                    <Link href={item.href} className="min-w-0 break-words font-semibold text-[var(--text-primary)] hover:underline">
                      {item.title}
                    </Link>
                  ) : (
                    <p className="min-w-0 break-words font-semibold text-[var(--text-primary)]">{item.title}</p>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {isPollRow ? (
                    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-[var(--brand-accent)] px-2.5 text-[length:12px] font-semibold leading-4 text-[var(--brand-accent-foreground)]">
                      <BarChart3 className="size-3.5" aria-hidden />
                      Anketa
                    </span>
                  ) : null}
                  {item.status ? <ContentStatusBadge status={item.status} deleted={item.deleted === true || trash} /> : null}
                  {item.pollBadges?.map((badge) => (
                    <span
                      key={badge}
                      className="inline-flex h-6 items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:12px] font-medium leading-4 text-[var(--text-muted)]"
                    >
                      {badge}
                    </span>
                  ))}
                  {isPagesTree ? (
                    isHubRow ? (
                      <>
                        <span className="inline-flex h-6 items-center gap-1 rounded-full bg-[var(--brand-accent)] px-2.5 text-[length:12px] font-semibold leading-4 text-[var(--brand-accent-foreground)]">
                          <FolderTree className="size-3.5" aria-hidden />
                          Rozcestník
                        </span>
                        <span className="text-[length:12px] font-medium text-[var(--text-muted)]">
                          ({subpageCountLabel(item.childCount ?? 0)})
                        </span>
                      </>
                    ) : (
                      <span className="inline-flex h-6 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">
                        <FileText className="size-3.5" aria-hidden />
                        Obsah
                      </span>
                    )
                  ) : item.isHub ? (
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
                <p className="mt-1 truncate text-[length:12px] text-[var(--text-muted)]">{item.meta}</p>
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
                {item.href && (canEdit || isPollRow) ? (
                  <Link
                    href={item.href}
                    className="inline-flex h-7 items-center rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
                  >
                    {item.editLabel ?? "Upravit"}
                  </Link>
                ) : null}
                {isPollRow && canEdit && item.canClosePoll ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => void closePollNow(item.id)}
                  >
                    <Lock className="size-3.5" aria-hidden />
                    Ukončit
                  </Button>
                ) : null}
                {isPollRow && item.pollExportHref ? (
                  <a
                    href={item.pollExportHref}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <Download className="size-3.5" aria-hidden />
                    CSV
                  </a>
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
          );
        })}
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
