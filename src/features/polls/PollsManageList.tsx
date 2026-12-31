"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, Download, Lock, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/EmptyState";
import { ContentStatusBadge } from "@/features/admin/ContentStatusBadge";
import { formatPragueDateTime } from "@/lib/prague-time";

export type ManagedPollRow = {
  id: string;
  title: string;
  status: string;
  isAnonymous: boolean;
  isMultipleChoice: boolean;
  isClosed: boolean;
  closesAt: string | null;
  totalVoters: number;
  optionCount: number;
  categoryName: string | null;
  canViewResults: boolean;
};

export function PollsManageList({
  polls,
  canEdit,
  canPublish,
  canDelete,
}: {
  polls: ManagedPollRow[];
  canEdit: boolean;
  canPublish: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function patchPoll(id: string, body: Record<string, unknown>) {
    setPendingId(id);
    setError(null);
    try {
      const response = await fetch(`/api/v1/polls/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message: string } };
        setError(payload.error?.message ?? "Akce se nezdařila.");
        return;
      }
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  async function deletePoll(id: string) {
    setPendingId(id);
    setError(null);
    try {
      const response = await fetch(`/api/v1/polls/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message: string } };
        setError(payload.error?.message ?? "Anketu se nepodařilo smazat.");
        return;
      }
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  if (polls.length === 0) {
    return (
      <EmptyState
        title="Zatím žádné ankety"
        description="Vytvořte rychlou anketu tlačítkem „+ Nová anketa“."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <p role="alert" className="text-[length:14px] text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {polls.map((poll) => {
          const busy = pendingId === poll.id;
          return (
            <li
              key={poll.id}
              className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] border-l-4 border-l-[var(--brand-accent)] bg-[var(--surface-raised)] px-4 py-3 sm:flex-row sm:items-start"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2">
                  <BarChart3 className="mt-1 size-4 shrink-0 text-[var(--brand-accent)]" aria-hidden />
                  <Link
                    href={`/sprava/ankety/${poll.id}`}
                    className="min-w-0 break-words font-semibold text-[var(--text-primary)] hover:underline"
                  >
                    {poll.title}
                  </Link>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <ContentStatusBadge status={poll.status} />
                  {poll.isClosed ? (
                    <span className="inline-flex h-6 items-center rounded-full bg-[var(--surface-muted)] px-2 text-[length:12px] font-medium text-[var(--text-muted)]">
                      Uzavřená
                    </span>
                  ) : null}
                  {poll.isAnonymous ? (
                    <span className="inline-flex h-6 items-center rounded-full bg-[var(--surface-muted)] px-2 text-[length:12px] font-medium text-[var(--text-muted)]">
                      Anonymní
                    </span>
                  ) : null}
                  {poll.isMultipleChoice ? (
                    <span className="inline-flex h-6 items-center rounded-full bg-[var(--surface-muted)] px-2 text-[length:12px] font-medium text-[var(--text-muted)]">
                      Více možností
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-[length:12px] text-[var(--text-muted)]">
                  {poll.optionCount} možností · {poll.totalVoters} hlasujících
                  {poll.categoryName ? ` · ${poll.categoryName}` : ""}
                  {poll.closesAt ? ` · uzavření ${formatPragueDateTime(new Date(poll.closesAt))}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Link
                  href={`/sprava/ankety/${poll.id}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Výsledky / Upravit
                </Link>
                {canPublish && poll.status !== "PUBLISHED" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void patchPoll(poll.id, { status: "PUBLISHED" })}
                  >
                    Publikovat
                  </Button>
                ) : null}
                {canEdit && poll.status === "PUBLISHED" && !poll.isClosed ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void patchPoll(poll.id, { closeNow: true })}
                  >
                    <Lock className="size-3.5" aria-hidden />
                    Ukončit
                  </Button>
                ) : null}
                {poll.canViewResults ? (
                  <a
                    href={`/api/v1/polls/${poll.id}/export`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <Download className="size-3.5" aria-hidden />
                    CSV
                  </a>
                ) : null}
                {canDelete ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void deletePoll(poll.id)}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                    Smazat
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
