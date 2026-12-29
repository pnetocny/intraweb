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

export function ManageSimpleTrashList({
  entityType,
  trash,
  items,
  canDelete,
  isAdmin,
  emptyTitle,
  emptyDescription,
}: {
  entityType: "PAGE" | "FORM";
  trash: boolean;
  items: Array<{ id: string; title: string; status: string; href?: string }>;
  canDelete: boolean;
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
      const url = entityType === "PAGE" ? `/api/v1/pages/${id}` : `/api/v1/forms/${id}`;
      const response = await fetch(url, { method: "DELETE" });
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
        body: JSON.stringify({ entityType, id, action: "restore" }),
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
        body: JSON.stringify({ entityType, id: purgeId, action: "purge" }),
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

  if (items.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.id} className="flex min-w-0 items-start justify-between gap-3 rounded-[var(--radius)] border border-[var(--border)] px-4 py-3">
            <div className="min-w-0">
              {item.href && !trash ? (
                <Link href={item.href} className="font-semibold hover:underline">
                  {item.title}
                </Link>
              ) : (
                <p className="font-semibold">{item.title}</p>
              )}
              <div className="mt-1">
                <ContentStatusBadge status={item.status} deleted={trash} />
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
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
            <DialogTitle>Trvale smazat položku?</DialogTitle>
            <DialogDescription>Tato akce je nevratná a smaže položku i její vazby.</DialogDescription>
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
