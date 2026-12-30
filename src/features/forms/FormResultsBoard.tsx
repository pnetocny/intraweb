"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  FORM_WORKFLOW_STATUSES,
  FORM_WORKFLOW_STATUS_LABELS,
  formatPayloadValue,
  type FormFieldDefinition,
  type FormWorkflowStatus,
} from "@/features/forms/form-schema";
import type { FormResultsSummary, FormSubmissionView } from "@/features/forms/form-results";

function BarRow({ label, count, max, suffix }: { label: string; count: number; max: number; suffix?: string }) {
  const width = max === 0 ? 0 : Math.round((count / max) * 100);
  return (
    <div className="grid grid-cols-[3rem_1fr_auto] items-center gap-2 text-[length:13px]">
      <span>{label}</span>
      <div className="h-3 overflow-hidden rounded-full bg-[var(--surface-muted)]">
        <div className="h-full rounded-full bg-[var(--brand-primary)]" style={{ width: `${width}%` }} />
      </div>
      <span className="text-[var(--text-muted)]">
        {count}
        {suffix ?? ""}
      </span>
    </div>
  );
}

function SemanticAxis({
  leftLabel,
  rightLabel,
  average,
  steps,
}: {
  leftLabel: string;
  rightLabel: string;
  average: number | null;
  steps: number;
}) {
  const position = average == null ? 50 : ((average - 1) / Math.max(steps - 1, 1)) * 100;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex justify-between gap-2 text-[length:13px]">
        <span className="min-w-0 break-words">{leftLabel}</span>
        <span className="min-w-0 break-words text-right">{rightLabel}</span>
      </div>
      <div className="relative h-3 rounded-full bg-[var(--surface-muted)]">
        <div
          className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--brand-primary)]"
          style={{ left: `${position}%` }}
        />
      </div>
      <p className="text-[length:12px] text-[var(--text-muted)]">
        Průměr: {average == null ? "—" : average.toLocaleString("cs-CZ")}
      </p>
    </div>
  );
}

export function FormResultsBoard({
  formId,
  fields,
  summary,
  submissions,
  assignableUsers,
  canManageWorkflow = false,
}: {
  formId: string;
  fields: FormFieldDefinition[];
  summary: FormResultsSummary;
  submissions: FormSubmissionView[];
  assignableUsers: Array<{ id: string; name: string }>;
  canManageWorkflow?: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"souhrn" | "odpovedi">("souhrn");
  const [statusFilter, setStatusFilter] = useState<FormWorkflowStatus | "ALL">("ALL");
  const [openId, setOpenId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { status: FormWorkflowStatus; assignedToId: string; note: string }>>(
    {},
  );

  const filtered = useMemo(
    () => submissions.filter((item) => statusFilter === "ALL" || item.workflowStatus === statusFilter),
    [statusFilter, submissions],
  );

  function draftFor(item: FormSubmissionView) {
    return (
      drafts[item.id] ?? {
        status: item.workflowStatus,
        assignedToId: item.assignedToId ?? "",
        note: item.internalNote ?? "",
      }
    );
  }

  async function saveWorkflow(item: FormSubmissionView) {
    const draft = draftFor(item);
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/forms/${formId}/submissions/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowStatus: draft.status,
          assignedToId: draft.assignedToId || null,
          internalNote: draft.note,
        }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message: string } };
        setError(payload.error?.message ?? "Změnu se nepodařilo uložit.");
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Přehled odpovědí">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "souhrn"}
          className={`rounded-[var(--radius)] border px-3 py-1.5 text-[length:14px] font-semibold ${
            tab === "souhrn"
              ? "border-[var(--brand-primary)] bg-[var(--surface-muted)] text-[var(--brand-primary)]"
              : "border-[var(--border)]"
          }`}
          onClick={() => setTab("souhrn")}
        >
          Souhrn / Statistiky
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "odpovedi"}
          className={`rounded-[var(--radius)] border px-3 py-1.5 text-[length:14px] font-semibold ${
            tab === "odpovedi"
              ? "border-[var(--brand-primary)] bg-[var(--surface-muted)] text-[var(--brand-primary)]"
              : "border-[var(--border)]"
          }`}
          onClick={() => setTab("odpovedi")}
        >
          Jednotlivé odpovědi
        </button>
        <a
          href={`/api/v1/forms/${formId}/submissions/export`}
          className="ml-auto text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Exportovat odpovědi (CSV)
        </a>
      </div>
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      {tab === "souhrn" ? (
        <div className="flex flex-col gap-4">
          <p className="text-[length:16px] font-semibold">Celkem odpovědí: {summary.total}</p>
          {summary.anonymous ? (
            <p className="text-[length:14px] text-[var(--text-muted)]">Anonymní průzkum — identita respondentů se nezobrazuje.</p>
          ) : null}
          {summary.ratings.map((rating) => {
            const max = Math.max(...rating.counts.map((item) => item.count), 0);
            return (
              <section key={rating.fieldId} className="rounded-[var(--radius)] border border-[var(--border)] p-3">
                <h2 className="text-[length:15px] font-semibold">{rating.label}</h2>
                <p className="mb-2 text-[length:13px] text-[var(--text-muted)]">
                  Průměr: {rating.average == null ? "—" : rating.average.toLocaleString("cs-CZ")}
                </p>
                <div className="flex flex-col gap-1">
                  {rating.counts.map((item) => (
                    <BarRow key={item.value} label={String(item.value)} count={item.count} max={max} />
                  ))}
                </div>
              </section>
            );
          })}
          {summary.semantics.map((semantic) => (
            <section key={semantic.fieldId} className="rounded-[var(--radius)] border border-[var(--border)] p-3">
              <h2 className="mb-3 text-[length:15px] font-semibold">{semantic.label}</h2>
              <div className="flex flex-col gap-3">
                {semantic.pairs.map((pair) => (
                  <SemanticAxis
                    key={pair.id}
                    leftLabel={pair.leftLabel}
                    rightLabel={pair.rightLabel}
                    average={pair.average}
                    steps={semantic.steps}
                  />
                ))}
              </div>
            </section>
          ))}
          {summary.choices.map((choice) => (
            <section key={choice.fieldId} className="rounded-[var(--radius)] border border-[var(--border)] p-3">
              <h2 className="mb-2 text-[length:15px] font-semibold">{choice.label}</h2>
              <div className="flex flex-col gap-1">
                {choice.options.map((option) => (
                  <BarRow
                    key={option.option}
                    label={option.option}
                    count={option.count}
                    max={Math.max(...choice.options.map((item) => item.count), 0)}
                    suffix={` (${option.percent} %)`}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <label className="flex max-w-xs flex-col gap-1 text-[length:13px]">
            Stav
            <select
              className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as FormWorkflowStatus | "ALL")}
            >
              <option value="ALL">Vše</option>
              {FORM_WORKFLOW_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {FORM_WORKFLOW_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </label>
          {filtered.length === 0 ? (
            <EmptyState title="Žádné odpovědi" description="Pro zvolený filtr tu teď nejsou žádné odpovědi." />
          ) : (
            <ul className="flex flex-col gap-2">
              {filtered.map((item) => {
                const open = openId === item.id;
                const draft = draftFor(item);
                return (
                  <li key={item.id} className="rounded-[var(--radius)] border border-[var(--border)] p-3">
                    <button
                      type="button"
                      className="flex w-full flex-col items-start gap-1 text-left"
                      onClick={() => setOpenId(open ? null : item.id)}
                    >
                      <span className="font-semibold">{item.respondent.label}</span>
                      <span className="text-[length:13px] text-[var(--text-muted)]">
                        {FORM_WORKFLOW_STATUS_LABELS[item.workflowStatus]}
                        {item.assignedToName ? ` · ${item.assignedToName}` : ""}
                      </span>
                    </button>
                    {open ? (
                      <div className="mt-3 flex flex-col gap-3">
                        {item.respondent.email ? (
                          <p className="text-[length:13px] text-[var(--text-muted)]">{item.respondent.email}</p>
                        ) : null}
                        <dl className="flex flex-col gap-1 text-[length:14px]">
                          {fields.map((field) => (
                            <div key={field.id}>
                              <dt className="font-medium">{field.label}</dt>
                              <dd className="text-[var(--text-muted)]">{formatPayloadValue(field, item.payload[field.id])}</dd>
                            </div>
                          ))}
                        </dl>
                        {canManageWorkflow ? (
                          <>
                            <label className="flex flex-col gap-1 text-[length:13px]">
                              Stav
                              <select
                                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
                                value={draft.status}
                                onChange={(event) =>
                                  setDrafts((current) => ({
                                    ...current,
                                    [item.id]: { ...draft, status: event.target.value as FormWorkflowStatus },
                                  }))
                                }
                              >
                                {FORM_WORKFLOW_STATUSES.map((status) => (
                                  <option key={status} value={status}>
                                    {FORM_WORKFLOW_STATUS_LABELS[status]}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="flex flex-col gap-1 text-[length:13px]">
                              Řešitel
                              <select
                                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
                                value={draft.assignedToId}
                                onChange={(event) =>
                                  setDrafts((current) => ({
                                    ...current,
                                    [item.id]: { ...draft, assignedToId: event.target.value },
                                  }))
                                }
                              >
                                <option value="">Nepřiřazeno</option>
                                {assignableUsers.map((person) => (
                                  <option key={person.id} value={person.id}>
                                    {person.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="flex flex-col gap-1 text-[length:13px]">
                              Interní poznámka
                              <Textarea
                                value={draft.note}
                                onChange={(event) =>
                                  setDrafts((current) => ({
                                    ...current,
                                    [item.id]: { ...draft, note: event.target.value },
                                  }))
                                }
                              />
                            </label>
                            <Button type="button" disabled={pending} onClick={() => void saveWorkflow(item)}>
                              Uložit zpracování
                            </Button>
                          </>
                        ) : (
                          <p className="text-[length:13px] text-[var(--text-muted)]">
                            Máte oprávnění pouze ke čtení odpovědí. Úprava stavu zpracování vyžaduje právo správy formulářů.
                          </p>
                        )}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
