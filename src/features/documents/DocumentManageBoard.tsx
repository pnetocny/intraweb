"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/EmptyState";
import { DocumentEditSheet } from "@/features/documents/DocumentEditSheet";
import { documentDownloadHref } from "@/lib/content-query";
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
  canEdit,
  canDelete,
  canPublish,
}: {
  items: DocumentManageItem[];
  canEdit: boolean;
  canDelete: boolean;
  canPublish: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [tag, setTag] = useState("");
  const [pending, setPending] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const allSelected = items.length > 0 && selected.length === items.length;

  async function runBulk(action: "archive" | "trash" | "addTag" | "removeTag") {
    if (selected.length === 0) {
      return;
    }
    setPending(true);
    setSummary(null);
    try {
      const response = await fetch("/api/v1/documents/bulk", {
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
      setSummary(
        `Upraveno ${payload.data.updated}, přeskočeno ${payload.data.skipped}${
          skippedTags > 0 ? ` (limit 5 štítků u ${skippedTags} položek)` : ""
        }.`,
      );
      setSelected([]);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function changeStatus(id: string, status: DocumentManageItem["status"]) {
    if (status === "PUBLISHED" && !canPublish) {
      setSummary("K publikování dokumentu nemáte oprávnění.");
      return;
    }
    setPending(true);
    setSummary(null);
    try {
      const response = await fetch(`/api/v1/documents/${id}`, {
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

  if (items.length === 0) {
    return <EmptyState title="Žádné položky" description="Zatím tu nejsou žádné položky ke správě." />;
  }

  return (
    <div className="flex flex-col gap-3">
      {selected.length > 0 ? (
        <div className="sticky top-[calc(var(--topbar-height)+8px)] z-10 flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-3">
          <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">Vybráno {selected.length}</p>
          <div className="flex flex-wrap gap-2">
            {canEdit ? (
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void runBulk("archive")}>
                Archivovat
              </Button>
            ) : null}
            {canDelete ? (
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void runBulk("trash")}>
                Přesunout do koše
              </Button>
            ) : null}
            {canEdit ? (
              <>
                <Input value={tag} onChange={(event) => setTag(event.target.value)} placeholder="Štítek" className="w-40" />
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
          <li key={item.id} className="flex min-w-0 flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] px-4 py-3 sm:flex-row sm:items-start">
            <Checkbox
              checked={selectedSet.has(item.id)}
              onChange={(event) =>
                setSelected((current) =>
                  event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id),
                )
              }
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-[var(--text-primary)]">{item.title}</p>
                <DocumentStatusBadge status={item.status} />
              </div>
              <p className="truncate text-[length:12px] text-[var(--text-muted)]">
                {item.categoryName} · {item.fileName}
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
                    value={item.status}
                    disabled={pending}
                    aria-label={`Stav dokumentu ${item.title}`}
                    onChange={(event) => void changeStatus(item.id, event.target.value as DocumentManageItem["status"])}
                  >
                    <option value="DRAFT">Koncept</option>
                    {canPublish || item.status === "PUBLISHED" ? <option value="PUBLISHED">Publikováno</option> : null}
                    <option value="ARCHIVED">Archivováno</option>
                  </select>
                </label>
              ) : (
                <DocumentStatusBadge status={item.status} />
              )}
              {canEdit ? (
                <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setEditId(item.id)}>
                  Upravit
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <DocumentEditSheet documentId={editId} canPublish={canPublish} onClose={() => setEditId(null)} />
    </div>
  );
}
