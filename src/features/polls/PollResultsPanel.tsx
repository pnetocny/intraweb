"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, ChevronDown, ChevronRight, Download, Lock } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatPragueDateTime } from "@/lib/prague-time";
import type { ManagedPollResults } from "@/features/polls/poll-types";

export function PollResultsPanel({
  results,
  canEdit,
}: {
  results: ManagedPollResults;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [expandedOptions, setExpandedOptions] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function closePoll() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/polls/${results.pollId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ closeNow: true }),
      });
      if (!response.ok) {
        const body = (await response.json()) as { error?: { message: string } };
        setError(body.error?.message ?? "Anketu se nepodařilo ukončit.");
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mb-6 flex max-w-[var(--article-max)] flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="size-5 text-[var(--brand-accent)]" aria-hidden />
            <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Vyhodnocení ankety</h2>
          </div>
          <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">
            Celková účast:{" "}
            <strong className="font-semibold text-[var(--text-primary)]">
              {results.totalVoters} hlasujících z {results.targetAudienceCount} v cílové skupině (
              {results.participationPercent} %)
            </strong>
            {results.isMultipleChoice ? ` · celkem ${results.totalVotes} hlasů` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && !results.isClosed && results.status === "PUBLISHED" ? (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void closePoll()}>
              <Lock className="size-4" aria-hidden />
              {pending ? "Ukončuji…" : "Ukončit anketu"}
            </Button>
          ) : null}
          <a
            href={`/api/v1/polls/${results.pollId}/export`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Download className="size-4" aria-hidden />
            Export CSV
          </a>
        </div>
      </div>

      {results.isAnonymous ? (
        <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[length:13px] text-[var(--text-muted)]">
          Anonymní anketa — identita hlasujících se nezobrazuje ani neexportuje do CSV.
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-[length:14px] text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}

      <ul className="flex flex-col gap-3">
        {results.options.map((option) => {
          const voters = option.voters ?? [];
          const expanded = Boolean(expandedOptions[option.id]);
          return (
            <li
              key={option.id}
              className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[length:14px]">
                <span className="font-semibold text-[var(--text-primary)]">{option.label}</span>
                <span className="text-[length:13px] font-semibold text-[var(--text-primary)]">
                  {option.voteCount} ({option.percent} %)
                </span>
              </div>
              <div
                className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
                role="progressbar"
                aria-valuenow={option.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${option.label}: ${option.percent} %`}
              >
                <div
                  className="h-full rounded-full bg-[var(--brand-primary)] transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, option.percent))}%` }}
                />
              </div>

              {!results.isAnonymous && voters.length > 0 ? (
                <div>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() =>
                      setExpandedOptions((current) => ({ ...current, [option.id]: !current[option.id] }))
                    }
                    className="inline-flex items-center gap-1 text-[length:12px] font-semibold text-[var(--brand-primary)] hover:underline"
                  >
                    {expanded ? (
                      <ChevronDown className="size-3.5" aria-hidden />
                    ) : (
                      <ChevronRight className="size-3.5" aria-hidden />
                    )}
                    Kdo hlasoval pro tuto možnost ({voters.length})
                  </button>
                  {expanded ? (
                    <ul className="mt-2 flex flex-col gap-1 border-t border-[var(--border)] pt-2 text-[length:12px] text-[var(--text-muted)]">
                      {voters.map((voter, idx) => (
                        <li key={`${voter.email}-${idx}`} className="flex flex-wrap justify-between gap-2">
                          <span className="text-[var(--text-primary)]">
                            {voter.name} ({voter.email})
                          </span>
                          <span>{formatPragueDateTime(new Date(voter.votedAt))}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
