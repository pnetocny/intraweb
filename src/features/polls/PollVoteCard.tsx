"use client";

import { useState } from "react";
import { BarChart3, CheckCircle2, Lock, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatPragueDate, formatPragueDateTime } from "@/lib/prague-time";
import type { ReaderPoll } from "@/features/polls/poll-types";

export type PollCardLayout = "card" | "home" | "featured" | "list" | "embedded";

function PollCoverImage({
  src,
  className,
  iconSize = "md",
  hideWhenEmpty = false,
}: {
  src: string | null;
  className: string;
  iconSize?: "sm" | "md";
  hideWhenEmpty?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const canRenderImage = Boolean(src && failedSrc !== src);

  if (canRenderImage && src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        className={`${className} bg-[var(--surface-muted)] object-cover`}
        onError={() => setFailedSrc(src)}
      />
    );
  }

  if (hideWhenEmpty) {
    return null;
  }

  return (
    <div
      className={`${className} flex items-center justify-center bg-[var(--brand-accent)]/12 text-[var(--brand-accent)]`}
    >
      <BarChart3 className={iconSize === "sm" ? "size-6" : "size-8"} aria-hidden />
    </div>
  );
}

export function PollVoteCard({
  poll: initialPoll,
  compact = false,
  layout,
}: {
  poll: ReaderPoll;
  compact?: boolean;
  layout?: PollCardLayout;
}) {
  const resolvedLayout: PollCardLayout = layout ?? (compact ? "home" : "card");
  const isHome = resolvedLayout === "home";
  const isFeatured = resolvedLayout === "featured";
  const isList = resolvedLayout === "list";
  const isEmbedded = resolvedLayout === "embedded";

  const [poll, setPoll] = useState<ReaderPoll>(initialPoll);
  const [selected, setSelected] = useState<string[]>(initialPoll.selectedOptionIds);
  const [editingVote, setEditingVote] = useState(!initialPoll.hasVoted);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showVotingControls = poll.canVote && (!poll.hasVoted || editingVote);
  const showResults = poll.resultsVisible && (!showVotingControls || poll.showResultsPolicy === "ALWAYS");
  const displayDate = new Date(poll.publishedAt ?? poll.updatedAt);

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

  const metaRow = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex h-5 items-center gap-1 rounded-full bg-[var(--brand-accent)] px-2 text-[length:12px] font-semibold leading-4 text-[var(--brand-accent-foreground)]">
        <BarChart3 className="size-3" aria-hidden />
        Anketa
      </span>
      {poll.categoryName ? <Badge variant="outline">{poll.categoryName}</Badge> : null}
      {!isHome && poll.isAnonymous ? (
        <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">
          Anonymní
        </span>
      ) : null}
      {!isHome && poll.isMultipleChoice ? (
        <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">
          Více odpovědí
        </span>
      ) : null}
      {poll.isClosed ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">
          <Lock className="size-3" aria-hidden />
          Uzavřená
        </span>
      ) : !isHome && poll.closesAt ? (
        <span className="text-[length:12px] leading-4 text-[var(--text-muted)]">
          Do {formatPragueDateTime(new Date(poll.closesAt))}
        </span>
      ) : null}
      <span
        className={`${isHome ? "ml-auto" : ""} text-[length:12px] leading-4 text-[var(--text-muted)]`}
      >
        {formatPragueDate(displayDate)}
      </span>
    </div>
  );

  const headingBlock = (
    <div>
      {isFeatured ? (
        <h2 className="break-words text-[length:22px] font-[650] leading-[30px] text-[var(--text-primary)]">
          {poll.title}
        </h2>
      ) : isHome ? (
        <p className="break-words text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">
          {poll.title}
        </p>
      ) : (
        <h2 className="break-words text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">
          {poll.title}
        </h2>
      )}
      {poll.description ? (
        <p
          className={`mt-1 text-[length:14px] leading-5 text-[var(--text-muted)] ${
            isHome || isList ? "line-clamp-2" : isFeatured ? "line-clamp-3 text-[length:16px] leading-6" : "line-clamp-3"
          }`}
        >
          {poll.description}
        </p>
      ) : null}
    </div>
  );

  const bodyControls = (
    <div className="mt-auto flex flex-col gap-2 pt-1">
      {showVotingControls ? (
        <div className="flex flex-col gap-1.5">
          <div
            role={poll.isMultipleChoice ? "group" : "radiogroup"}
            aria-label={poll.title}
            className="flex flex-col gap-1.5"
          >
            {poll.options.map((option) => {
              const checked = selected.includes(option.id);
              return (
                <label
                  key={option.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-[var(--radius)] border ${
                    isHome ? "px-2.5 py-1.5 text-[length:13px]" : "px-3 py-2 text-[length:14px]"
                  } transition-colors ${
                    checked
                      ? "border-[var(--brand-accent)] bg-[var(--surface)] font-medium text-[var(--text-primary)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  <input
                    type={poll.isMultipleChoice ? "checkbox" : "radio"}
                    name={`poll-${poll.id}`}
                    checked={checked}
                    onChange={() => toggleOption(option.id)}
                    className="size-4 accent-[var(--brand-accent)]"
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
        <div className="flex flex-col gap-1.5">
          <ul className="flex flex-col gap-1.5">
            {poll.options.map((option) => {
              const isMine = poll.selectedOptionIds.includes(option.id);
              const pct = option.percent ?? 0;
              const count = option.voteCount ?? 0;
              return (
                <li
                  key={option.id}
                  className={`flex flex-col gap-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] ${
                    isHome ? "px-2.5 py-1.5" : "px-3 py-2"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[length:13px]">
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[var(--text-primary)]">
                      {isMine ? (
                        <CheckCircle2 className="size-3.5 shrink-0 text-[var(--status-success)]" aria-hidden />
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
                      className="h-full rounded-full bg-[var(--brand-accent)] transition-all"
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
              <Button type="button" size="sm" variant="outline" onClick={() => setEditingVote(true)}>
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
    </div>
  );

  const accentSurface =
    "border border-[var(--brand-accent)]/40 border-l-4 border-l-[var(--brand-accent)] bg-[var(--prose-highlight-accent)]";

  if (isFeatured) {
    return (
      <article
        data-poll-id={poll.id}
        className={`mb-6 min-w-0 overflow-hidden rounded-[var(--radius)] ${accentSurface} md:grid md:grid-cols-2`}
      >
        <div className="min-h-48">
          <PollCoverImage src={poll.coverSrc} className="aspect-video h-full w-full md:aspect-auto md:min-h-64" />
        </div>
        <div className="flex h-full flex-col gap-3 p-4 sm:p-5">
          {metaRow}
          {headingBlock}
          {bodyControls}
        </div>
      </article>
    );
  }

  if (isList) {
    return (
      <article
        data-poll-id={poll.id}
        className={`flex min-w-0 flex-col gap-3 rounded-[var(--radius)] ${accentSurface} p-3 sm:flex-row`}
      >
        <div className="w-full shrink-0 sm:w-48">
          <PollCoverImage src={poll.coverSrc} className="aspect-video w-full rounded-[var(--radius)]" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          {metaRow}
          {headingBlock}
          {bodyControls}
        </div>
      </article>
    );
  }

  if (isEmbedded) {
    return (
      <article
        data-poll-id={poll.id}
        className={`flex min-w-0 flex-col gap-3 overflow-hidden rounded-[var(--radius)] ${accentSurface} p-4 sm:p-5`}
      >
        <PollCoverImage
          src={poll.coverSrc}
          className="aspect-video w-full rounded-[var(--radius)]"
          hideWhenEmpty
        />
        {metaRow}
        {headingBlock}
        {bodyControls}
      </article>
    );
  }

  return (
    <article
      data-poll-id={poll.id}
      className={`flex h-full min-w-0 flex-col overflow-hidden rounded-[var(--radius)] ${accentSurface}`}
    >
      <PollCoverImage
        src={poll.coverSrc}
        className={isHome ? "h-32 w-full" : "aspect-video w-full"}
        iconSize={isHome ? "sm" : "md"}
      />
      <div className={`flex flex-1 flex-col ${isHome ? "gap-2 p-3" : "gap-3 p-4"}`}>
        {metaRow}
        {headingBlock}
        {bodyControls}
      </div>
    </article>
  );
}
