"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/EmptyState";
import { DocumentEditSheet } from "@/features/documents/DocumentEditSheet";
import {
  documentDownloadHref,
  UNCATEGORIZED_CATEGORY_LABEL,
  UNCATEGORIZED_CATEGORY_VALUE,
} from "@/lib/content-query";
import { ManageLifecycleDates } from "@/features/admin/ManageLifecycleDates";

export type DocumentManageItem = {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  categoryName: string;
  createdAt: string;
  publishedAt: string | null;
  archivedAt: string | null;
  deletedAt: string | null;
};

const STATUS_LABELS: Record<DocumentManageItem["status"], string> = {
  DRAFT: "Koncept",
  PUBLISHED: "Publikováno",
  ARCHIVED: "Archivováno",
};

const STATUS_BADGE_CLASS: Record<DocumentManageItem["status"], string> = {
  DRAFT: "bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  PUBLISHED: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
  ARCHIVED: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
};

function bulkSelectionHeading(count: number): string {
  if (count === 1) {
    return "Hromadné akce (vybrán 1 dokument)";
  }
  if (count >= 2 && count <= 4) {
    return `Hromadné akce (vybrány ${count} dokumenty)`;
  }
  return `Hromadné akce (vybráno ${count} dokumentů)`;
}

function DocumentStatusBadge({ status }: { status: DocumentManageItem["status"] }) {
  return (
    <span
      className={`inline-flex h-6 items-center rounded-full px-2 text-[length:12px] font-semibold leading-4 ${STATUS_BADGE_CLASS[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

export function DocumentManageBoard({
  items,
  categories = [],
  canEdit,
  canDelete,
  canPublish,
  canExport = false,
}: {
  items: DocumentManageItem[];
  categories?: Array<{ id: string; name: string }>;
  canEdit: boolean;
  canDelete: boolean;
  canPublish: boolean;
  canExport?: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [selected, setSelected] = useState<string[]>([]);
  const [tag, setTag] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [bulkPending, setBulkPending] = useState(false);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [overrides, setOverrides] = useState<
    Record<
      string,
      {
        status?: DocumentManageItem["status"];
        previousStatus?: DocumentManageItem["status"];
        title?: string;
        previousTitle?: string;
        categoryName?: string;
        previousCategoryName?: string;
      }
    >
  >({});
  const [summary, setSummary] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);

  const validItemIds = useMemo(() => new Set(items.map((item) => item.id)), [items]);
  const effectiveSelected = useMemo(
    () => selected.filter((id) => validItemIds.has(id)),
    [selected, validItemIds],
  );
  const selectedSet = useMemo(() => new Set(effectiveSelected), [effectiveSelected]);
  const allSelected = items.length > 0 && effectiveSelected.length === items.length;

  const exportSelectedHref = useMemo(() => {
    const params = new URLSearchParams();
    for (const id of effectiveSelected) {
      params.append("ids", id);
    }
    return `/api/v1/documents/export?${params.toString()}`;
  }, [effectiveSelected]);

  async function runBulk(
    action: "publish" | "draft" | "archive" | "trash" | "addTag" | "removeTag" | "setCategory",
  ) {
    if (effectiveSelected.length === 0) {
      return;
    }
    if (action === "publish" && !canPublish) {
      setSummary("K hromadnému publikování dokumentů nemáte oprávnění.");
      return;
    }
    if (action === "setCategory" && !categoryId) {
      setSummary("Vyberte cílovou kategorii.");
      return;
    }
    setBulkPending(true);
    setSummary(null);
    try {
      const response = await fetch("/api/v1/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: effectiveSelected,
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
      let payload: {
        data?: { updated: number; skipped: number; errors: Array<{ id: string; issue: string }> };
        error?: { message?: string };
      } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        // Nevalidní JSON
      }
      if (!response.ok || !payload.data) {
        setSummary(payload.error?.message ?? "Hromadná akce se nezdařila.");
        return;
      }
      const skippedTags = payload.data.errors.filter((item) => item.issue === "max_tags").length;
      const alreadyPublished = payload.data.errors.filter((item) => item.issue === "already_published").length;
      const alreadyDraft = payload.data.errors.filter((item) => item.issue === "already_draft").length;
      const alreadyInCategory = payload.data.errors.filter((item) => item.issue === "already_in_category").length;
      const detailParts: string[] = [];
      if (skippedTags > 0) {
        detailParts.push(`limit 5 štítků u ${skippedTags} položek`);
      }
      if (alreadyPublished > 0) {
        detailParts.push(`již publikováno: ${alreadyPublished}`);
      }
      if (alreadyDraft > 0) {
        detailParts.push(`již koncept: ${alreadyDraft}`);
      }
      if (alreadyInCategory > 0) {
        detailParts.push(`již v kategorii: ${alreadyInCategory}`);
      }

      if (action === "publish" || action === "draft" || action === "archive") {
        const nextStatus: DocumentManageItem["status"] =
          action === "publish" ? "PUBLISHED" : action === "draft" ? "DRAFT" : "ARCHIVED";
        const errorIds = new Set(payload.data.errors.map((err) => err.id));
        const byId = new Map(items.map((item) => [item.id, item]));
        setOverrides((current) => {
          const next = { ...current };
          for (const id of effectiveSelected) {
            if (!errorIds.has(id)) {
              next[id] = {
                ...next[id],
                status: nextStatus,
                previousStatus: byId.get(id)?.status,
              };
            }
          }
          return next;
        });
      }

      if (action === "setCategory") {
        const targetCategoryName =
          categoryId === UNCATEGORIZED_CATEGORY_VALUE
            ? UNCATEGORIZED_CATEGORY_LABEL
            : categories.find((cat) => cat.id === categoryId)?.name;
        if (targetCategoryName) {
          const errorIds = new Set(payload.data.errors.map((err) => err.id));
          const byId = new Map(items.map((item) => [item.id, item]));
          setOverrides((current) => {
            const next = { ...current };
            for (const id of effectiveSelected) {
              if (!errorIds.has(id)) {
                next[id] = {
                  ...next[id],
                  categoryName: targetCategoryName,
                  previousCategoryName: byId.get(id)?.categoryName,
                };
              }
            }
            return next;
          });
        }
      }

      setSummary(
        `Upraveno ${payload.data.updated}, přeskočeno ${payload.data.skipped}${
          detailParts.length > 0 ? ` (${detailParts.join(", ")})` : ""
        }.`,
      );
      setSelected([]);
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setSummary("Spojení se serverem při hromadné akci selhalo. Zkuste to znovu.");
    } finally {
      setBulkPending(false);
    }
  }

  async function changeStatus(id: string, status: DocumentManageItem["status"]) {
    if (status === "PUBLISHED" && !canPublish) {
      setSummary("K publikování dokumentu nemáte oprávnění.");
      return;
    }
    setBusyIds((current) => ({ ...current, [id]: true }));
    setSummary(null);
    try {
      const response = await fetch(`/api/v1/documents/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      let payload: { data?: { status?: DocumentManageItem["status"] }; error?: { message?: string } } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        // Nevalidní JSON
      }
      if (!response.ok) {
        setSummary(payload.error?.message ?? "Změna stavu se nezdařila.");
        return;
      }
      const currentServerStatus = items.find((item) => item.id === id)?.status;
      setOverrides((current) => ({
        ...current,
        [id]: {
          ...current[id],
          status: payload.data?.status ?? status,
          previousStatus: currentServerStatus,
        },
      }));
      setSummary(`Stav dokumentu byl změněn na „${STATUS_LABELS[status]}“.`);
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setSummary("Spojení se serverem při změně stavu selhalo. Zkuste to znovu.");
    } finally {
      setBusyIds((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  }

  if (items.length === 0) {
    return <EmptyState title="Žádné položky" description="Zatím tu nejsou žádné položky ke správě." />;
  }

  return (
    <div className="flex flex-col gap-3">
      {effectiveSelected.length > 0 ? (
        <div className="sticky top-[calc(var(--topbar-height)+8px)] z-10 flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-3 shadow-xs">
          <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">
            {bulkSelectionHeading(effectiveSelected.length)}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {canPublish ? (
              <Button type="button" size="sm" variant="default" disabled={bulkPending} onClick={() => void runBulk("publish")}>
                Publikovat
              </Button>
            ) : null}
            {canEdit ? (
              <Button type="button" size="sm" variant="outline" disabled={bulkPending} onClick={() => void runBulk("draft")}>
                Koncept
              </Button>
            ) : null}
            {canEdit ? (
              <Button type="button" size="sm" variant="outline" disabled={bulkPending} onClick={() => void runBulk("archive")}>
                Archivovat
              </Button>
            ) : null}
            {canDelete ? (
              <Button type="button" size="sm" variant="outline" disabled={bulkPending} onClick={() => void runBulk("trash")}>
                Přesunout do koše
              </Button>
            ) : null}
            {canExport ? (
              <a href={exportSelectedHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Exportovat do CSV
              </a>
            ) : null}
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Cílová kategorie pro vybrané dokumenty"
                  value={categoryId}
                  disabled={bulkPending}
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
                  disabled={bulkPending || !categoryId}
                  onClick={() => void runBulk("setCategory")}
                >
                  Změnit kategorii
                </Button>
              </div>
            ) : null}
            {canEdit ? (
              <>
                <Input
                  value={tag}
                  onChange={(event) => setTag(event.target.value)}
                  placeholder="Štítek"
                  className="w-40"
                />
                <Button type="button" size="sm" variant="outline" disabled={bulkPending} onClick={() => void runBulk("addTag")}>
                  Přidat štítek
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={bulkPending} onClick={() => void runBulk("removeTag")}>
                  Odebrat štítek
                </Button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
      {summary ? (
        <p className="text-[length:14px] text-[var(--text-muted)]" role="status">
          {summary}
        </p>
      ) : null}
      <label className="flex items-center gap-2 text-[length:14px]">
        <Checkbox
          checked={allSelected}
          onChange={(event) => setSelected(event.target.checked ? items.map((item) => item.id) : [])}
        />
        Vybrat vše na stránce
      </label>
      <ul className="flex flex-col gap-2">
        {items.map((item) => {
          const override = overrides[item.id];
          const statusOverrideActive =
            override?.status !== undefined && override.previousStatus === item.status;
          const titleOverrideActive =
            override?.title !== undefined && override.previousTitle === item.title;
          const categoryOverrideActive =
            override?.categoryName !== undefined && override.previousCategoryName === item.categoryName;
          const effectiveStatus = statusOverrideActive ? override.status! : item.status;
          const effectiveTitle = titleOverrideActive ? override.title! : item.title;
          const effectiveCategoryName = categoryOverrideActive ? override.categoryName! : item.categoryName;
          const rowBusy = bulkPending || busyIds[item.id] === true;
          const isSelected = selectedSet.has(item.id);
          const cardClass = isSelected
            ? "border border-[var(--brand-primary)] bg-[var(--surface-raised)] shadow-xs ring-1 ring-[var(--brand-primary)]"
            : "border border-[var(--border)] bg-[var(--surface-raised)] shadow-xs hover:border-[var(--brand-secondary)]";

          return (
            <li
              key={item.id}
              className={`flex min-w-0 flex-col gap-3 rounded-[var(--radius)] px-4 py-3 transition-colors sm:flex-row sm:items-start ${cardClass}`}
            >
              <div className="mt-0.5 shrink-0">
                <Checkbox
                  checked={isSelected}
                  onChange={(event) =>
                    setSelected((current) =>
                      event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id),
                    )
                  }
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="break-words font-semibold text-[var(--text-primary)]">{effectiveTitle}</p>
                  <DocumentStatusBadge status={effectiveStatus} />
                  {busyIds[item.id] ? (
                    <span className="text-[length:12px] text-[var(--text-muted)]">Ukládám…</span>
                  ) : null}
                </div>
                <p className="mt-1 truncate text-[length:12px] text-[var(--text-muted)]">
                  {effectiveTitle.trim() === item.fileName.trim()
                    ? effectiveCategoryName
                    : `${effectiveCategoryName} · ${item.fileName}`}
                </p>
                <ManageLifecycleDates
                  createdAt={item.createdAt}
                  publishedAt={item.publishedAt}
                  archivedAt={item.archivedAt}
                  deletedAt={item.deletedAt}
                />
                <a
                  href={documentDownloadHref(item.id, { disposition: "attachment", adminPreview: true })}
                  className="text-[length:14px] text-[var(--brand-primary)] underline-offset-4 hover:underline"
                >
                  Stáhnout
                </a>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {canEdit ? (
                  <label className="flex items-center gap-2 text-[length:12px] text-[var(--text-muted)]">
                    Stav
                    <select
                      className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
                      value={effectiveStatus}
                      disabled={rowBusy}
                      aria-label={`Stav dokumentu ${effectiveTitle}`}
                      onChange={(event) => void changeStatus(item.id, event.target.value as DocumentManageItem["status"])}
                    >
                      <option value="DRAFT">Koncept</option>
                      {canPublish || effectiveStatus === "PUBLISHED" ? <option value="PUBLISHED">Publikováno</option> : null}
                      <option value="ARCHIVED">Archivováno</option>
                    </select>
                  </label>
                ) : (
                  <DocumentStatusBadge status={effectiveStatus} />
                )}
                {canEdit ? (
                  <Button type="button" size="sm" variant="outline" disabled={rowBusy} onClick={() => setEditId(item.id)}>
                    Upravit
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <DocumentEditSheet
        documentId={editId}
        canPublish={canPublish}
        onClose={() => setEditId(null)}
        onSaved={(updated) => {
          const currentItem = items.find((item) => item.id === updated.id);
          setOverrides((current) => ({
            ...current,
            [updated.id]: {
              title: updated.title,
              previousTitle: currentItem?.title,
              status: updated.status,
              previousStatus: currentItem?.status,
            },
          }));
          setSummary(`Dokument „${updated.title}“ byl uložen.`);
        }}
      />
    </div>
  );
}
