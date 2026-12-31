"use client";

import { useState } from "react";
import { BarChart3, CheckCircle2, Lock, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatPragueDateTime } from "@/lib/prague-time";
import type { ReaderPoll } from "@/features/polls/poll-types";

export function PollVoteCard({
  poll: initialPoll,
  compact = false,
}: {
  poll: ReaderPoll;
  compact?: boolean;
}) {
  const [poll, setPoll] = useState<ReaderPoll>(initialPoll);
  const [selected, setSelected] = useState<string[]>(initialPoll.selectedOptionIds);
  const [editingVote, setEditingVote] = useState(!initialPoll.hasVoted);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showVotingControls = poll.canVote && (!poll.hasVoted || editingVote);
  const showResults = poll.resultsVisible && (!showVotingControls || poll.showResultsPolicy === "ALWAYS");

  function toggleOption(optionId: string) {
    setError(null);
    if (!poll.isMultipleChoice) {
      setSelected([optionId]);
      return;
    }
    setSelected((current) =>
      current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId],
    );
  }

  async function submitVote() {
    if (selected.length === 0) {
      setError("Vyberte alespoň jednu možnost.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/polls/${poll.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionIds: selected }),
      });
      const payload = (await response.json()) as {
        data?: ReaderPoll;
        error?: { message: string };
      };
      if (!response.ok || !payload.data) {
        setError(payload.error?.message ?? "Hlas se nepodařilo uložit.");
        return;
      }
      setPoll(payload.data);
      setSelected(payload.data.selectedOptionIds);
      setEditingVote(false);
    } finally {
      setPending(false);
    }
  }

  return (
    <article
      data-poll-id={poll.id}
      className={`flex min-w-0 flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] border-l-4 border-l-[var(--brand-accent)] bg-[var(--prose-highlight-accent)] ${
        compact ? "p-3 sm:p-4" : "p-4 sm:p-5"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-6 items-center gap-1 rounded-full bg-[var(--brand-accent)] px-2.5 text-[length:12px] font-semibold leading-4 text-[var(--brand-accent-foreground)]">
          <BarChart3 className="size-3.5" aria-hidden />
          Anketa
        </span>
        {poll.categoryName ? <Badge variant="outline">{poll.categoryName}</Badge> : null}
        {poll.isAnonymous ? (
          <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[length:12px] font-medium text-[var(--text-muted)]">
            Anonymní
          </span>
        ) : null}
        {poll.isMultipleChoice ? (
          <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[length:12px] font-medium text-[var(--text-muted)]">
            Více odpovědí
          </span>
        ) : null}
        {poll.isClosed ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[length:12px] font-medium text-[var(--text-muted)]">
            <Lock className="size-3" aria-hidden />
            Uzavřená
          </span>
        ) : poll.closesAt ? (
          <span className="text-[length:12px] text-[var(--text-muted)]">
            Do {formatPragueDateTime(new Date(poll.closesAt))}
          </span>
        ) : null}
      </div>

      <div>
        <h3 className="break-words text-[length:17px] font-semibold leading-6 text-[var(--text-primary)]">
          {poll.title}
        </h3>
        {poll.description ? (
          <p className="mt-1 text-[length:14px] leading-5 text-[var(--text-muted)]">{poll.description}</p>
        ) : null}
      </div>

      {showVotingControls ? (
        <div className="flex flex-col gap-2">
          <div
            role={poll.isMultipleChoice ? "group" : "radiogroup"}
            aria-label={poll.title}
            className="flex flex-col gap-2"
          >
            {poll.options.map((option) => {
              const checked = selected.includes(option.id);
              return (
                <label
                  key={option.id}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-[var(--radius)] border px-3 py-2 text-[length:14px] transition-colors ${
                    checked
                      ? "border-[var(--brand-primary)] bg-[var(--surface)] font-medium text-[var(--text-primary)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  <input
                    type={poll.isMultipleChoice ? "checkbox" : "radio"}
                    name={`poll-${poll.id}`}
                    checked={checked}
                    onChange={() => toggleOption(option.id)}
                    className="size-4 accent-[var(--brand-primary)]"
                  />
                  <span className="min-w-0 flex-1 break-words">{option.label}</span>
                  {poll.resultsVisible && typeof option.percent === "number" ? (
                    <span className="shrink-0 text-[length:12px] text-[var(--text-muted)]">
                      {option.percent} %
                    </span>
                  ) : null}
                </label>
              );
            })}
          </div>
          {error ? (
            <p role="alert" className="text-[length:13px] text-[var(--status-danger)]">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              disabled={pending || selected.length === 0}
              onClick={() => void submitVote()}
            >
              {pending ? "Ukládám hlas…" : poll.hasVoted ? "Uložit změnu hlasu" : "Hlasovat"}
            </Button>
            {poll.hasVoted && editingVote ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setSelected(poll.selectedOptionIds);
                  setEditingVote(false);
                }}
              >
                Zrušit
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {showResults ? (
        <div className="flex flex-col gap-2">
          <ul className="flex flex-col gap-2">
            {poll.options.map((option) => {
              const isMine = poll.selectedOptionIds.includes(option.id);
              const pct = option.percent ?? 0;
              const count = option.voteCount ?? 0;
              return (
                <li
                  key={option.id}
                  className="flex flex-col gap-1.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[length:13px]">
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[var(--text-primary)]">
                      {isMine ? (
                        <CheckCircle2 className="size-4 shrink-0 text-[var(--status-success)]" aria-hidden />
                      ) : null}
                      <span className="break-words">{option.label}</span>
                    </span>
                    <span className="shrink-0 font-semibold text-[var(--text-primary)]">
                      {pct} % ({count})
                    </span>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${option.label}: ${pct} %`}
                  >
                    <div
                      className="h-full rounded-full bg-[var(--brand-primary)] transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[length:12px] text-[var(--text-muted)]">
            <span>
              Celkem hlasovalo:{" "}
              <strong className="font-semibold text-[var(--text-primary)]">{poll.totalVoters ?? 0}</strong>
            </span>
            {poll.hasVoted && poll.allowChangeVote && !poll.isClosed && !editingVote ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setEditingVote(true)}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Změnit hlas
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {poll.hasVoted && !poll.resultsVisible && !editingVote ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[length:13px] text-[var(--text-primary)]">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="size-4 text-[var(--status-success)]" aria-hidden />
            Děkujeme za váš hlas. Výsledky se zobrazí po uzavření ankety.
          </span>
          {poll.allowChangeVote && !poll.isClosed ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setEditingVote(true)}>
              Změnit hlas
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
