"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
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

function formatSubmissionCount(count: number): string {
  const abs = Math.abs(count);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) {
    return `${count} odpovědí`;
  }
  if (mod10 === 1) {
    return `${count} odpověď`;
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return `${count} odpovědi`;
  }
  return `${count} odpovědí`;
}

export type FormManageItem = {
  id: string;
  title: string;
  status: string;
  submissionCount: number;
  createdAt: string;
  publishedAt: string | null;
  archivedAt: string | null;
  deletedAt: string | null;
};

export function FormManageBoard({
  trash,
  items,
  canEdit,
  canDelete,
  canPublish,
  isAdmin,
  emptyTitle,
  emptyDescription,
}: {
  trash: boolean;
  items: FormManageItem[];
  canEdit: boolean;
  canDelete: boolean;
  canPublish: boolean;
  isAdmin: boolean;
  emptyTitle: string;
  emptyDescription: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [purgeId, setPurgeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function trashOne(id: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/forms/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message: string } };
        setError(payload.error?.message ?? "Přesun do koše se nezdařil.");
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function restoreOne(id: string) {
    setPending(true);
    try {
      await fetch("/api/v1/admin/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "FORM", id, action: "restore" }),
      });
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function purgeOne() {
    if (!purgeId) {
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/v1/admin/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "FORM", id: purgeId, action: "purge" }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message: string } };
        setError(payload.error?.message ?? "Trvalé smazání se nezdařilo.");
      }
      setPurgeId(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function changeStatus(id: string, status: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/forms/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message: string } };
        setError(payload.error?.message ?? "Stav se nepodařilo změnit.");
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  if (items.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex min-w-0 flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] px-4 py-3 md:flex-row md:items-start md:justify-between"
          >
            <div className="min-w-0">
              {!trash && canEdit ? (
                <Link href={`/sprava/formulare/${item.id}`} className="font-semibold hover:underline">
                  {item.title}
                </Link>
              ) : (
                <p className="font-semibold">{item.title}</p>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <ContentStatusBadge status={item.status} deleted={trash} />
                <span className="text-[length:13px] text-[var(--text-muted)]">
                  {formatSubmissionCount(item.submissionCount)}
                </span>
              </div>
              <ManageLifecycleDates
                createdAt={item.createdAt}
                publishedAt={item.publishedAt}
                archivedAt={item.archivedAt}
                deletedAt={item.deletedAt}
                trash={trash}
              />
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {!trash ? (
                <Link
                  href={`/sprava/formulare/${item.id}/odpovedi`}
                  className="text-[length:13px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
                >
                  Odpovědi
                </Link>
              ) : null}
              {!trash && canEdit ? (
                <select
                  className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:13px]"
                  value={item.status}
                  disabled={pending}
                  aria-label={`Stav formuláře ${item.title}`}
                  onChange={(event) => void changeStatus(item.id, event.target.value)}
                >
                  <option value="DRAFT">Koncept</option>
                  <option value="PUBLISHED" disabled={!canPublish && item.status !== "PUBLISHED"}>
                    Publikováno
                  </option>
                  <option value="ARCHIVED">Archivováno</option>
                </select>
              ) : null}
              {!trash && canDelete ? (
                <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void trashOne(item.id)}>
                  Do koše
                </Button>
              ) : null}
              {trash && canDelete ? (
                <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void restoreOne(item.id)}>
                  Obnovit
                </Button>
              ) : null}
              {trash && isAdmin ? (
                <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => setPurgeId(item.id)}>
                  Trvale smazat
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={purgeId !== null} onOpenChange={(open) => (!open ? setPurgeId(null) : undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Trvale smazat formulář?</DialogTitle>
            <DialogDescription>Tato akce je nevratná a smaže formulář i jeho odpovědi.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPurgeId(null)}>
              Zrušit
            </Button>
            <Button type="button" variant="destructive" disabled={pending} onClick={() => void purgeOne()}>
              Trvale smazat
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
