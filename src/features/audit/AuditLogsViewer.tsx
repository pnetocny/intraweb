"use client";

import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, Filter, RotateCcw, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { AUDIT_CATEGORIES } from "@/features/audit/audit-catalog";
import type { AuditLogPageResult } from "@/features/audit/audit-service";

type FilterState = {
  from: string;
  to: string;
  category: string;
  actor: string;
  entityId: string;
  q: string;
  pageSize: number;
};

const EMPTY_FILTERS: FilterState = {
  from: "",
  to: "",
  category: "",
  actor: "",
  entityId: "",
  q: "",
  pageSize: 25,
};

function buildQueryParams(filters: FilterState, page: number): string {
  const params = new URLSearchParams();
  if (filters.from) {
    params.set("from", filters.from);
  }
  if (filters.to) {
    params.set("to", filters.to);
  }
  if (filters.category) {
    params.set("category", filters.category);
  }
  if (filters.actor.trim()) {
    params.set("actor", filters.actor.trim());
  }
  if (filters.entityId.trim()) {
    params.set("entityId", filters.entityId.trim());
  }
  if (filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  params.set("page", String(page));
  params.set("pageSize", String(filters.pageSize));
  return params.toString();
}

export function AuditLogsViewer({ initialData }: { initialData: AuditLogPageResult }) {
  const [draft, setDraft] = useState<FilterState>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<FilterState>(EMPTY_FILTERS);
  const [data, setData] = useState<AuditLogPageResult>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  async function loadPage(filters: FilterState, page: number) {
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryParams(filters, page);
      const response = await fetch(`/api/v1/admin/audit/logs?${qs}`, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as
        | { data?: AuditLogPageResult; error?: { message?: string } }
        | null;
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Nepodařilo se načíst auditní záznamy.");
      }
      setData(body.data);
      setApplied(filters);
    } catch (caught: unknown) {
      setError(
        caught instanceof Error ? caught.message : "Nepodařilo se načíst auditní záznamy.",
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    void loadPage(draft, 1);
  }

  function handleReset() {
    setDraft(EMPTY_FILTERS);
    void loadPage(EMPTY_FILTERS, 1);
  }

  const exportParams = (() => {
    const params = new URLSearchParams();
    params.set("dataset", "audit-log");
    if (applied.from) {
      params.set("from", applied.from);
    }
    if (applied.to) {
      params.set("to", applied.to);
    }
    if (applied.category) {
      params.set("category", applied.category);
    }
    if (applied.actor.trim()) {
      params.set("actor", applied.actor.trim());
    }
    if (applied.entityId.trim()) {
      params.set("entityId", applied.entityId.trim());
    }
    if (applied.q.trim()) {
      params.set("q", applied.q.trim());
    }
    return params.toString();
  })();

  const fromIndex = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const toIndex = Math.min(data.total, data.page * data.pageSize);

  return (
    <div className="flex flex-col gap-5">
      {error ? <ErrorState message={error} /> : null}

      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[length:15px] font-semibold">
            <Filter className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
            Filtrování auditních událostí
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/v1/admin/audit/export?${exportParams}&format=csv`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Stáhnout CSV
            </a>
            <a
              href={`/api/v1/admin/audit/export?${exportParams}&format=jsonl`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Stáhnout JSONL
            </a>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex flex-col gap-1 text-[length:13px] font-medium">
            Od data
            <Input
              type="date"
              value={draft.from}
              onChange={(event) => setDraft((prev) => ({ ...prev, from: event.target.value }))}
            />
          </label>

          <label className="flex flex-col gap-1 text-[length:13px] font-medium">
            Do data
            <Input
              type="date"
              value={draft.to}
              onChange={(event) => setDraft((prev) => ({ ...prev, to: event.target.value }))}
            />
          </label>

          <label className="flex flex-col gap-1 text-[length:13px] font-medium">
            Oblast
            <select
              className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:13px] text-[var(--text-primary)]"
              value={draft.category}
              onChange={(event) => setDraft((prev) => ({ ...prev, category: event.target.value }))}
            >
              <option value="">Všechny oblasti</option>
              {AUDIT_CATEGORIES.map((category) => (
                <option key={category.key} value={category.key}>
                  {category.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-[length:13px] font-medium">
            Aktér (jméno nebo e-mail)
            <Input
              placeholder="např. Novák nebo t5@..."
              value={draft.actor}
              onChange={(event) => setDraft((prev) => ({ ...prev, actor: event.target.value }))}
            />
          </label>

          <label className="flex flex-col gap-1 text-[length:13px] font-medium">
            ID entity
            <Input
              placeholder="UUID nebo identifikátor"
              value={draft.entityId}
              onChange={(event) => setDraft((prev) => ({ ...prev, entityId: event.target.value }))}
            />
          </label>

          <label className="flex flex-col gap-1 text-[length:13px] font-medium">
            Textové hledání
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <Input
                className="pl-8"
                placeholder="Akce, entita nebo uživatel…"
                value={draft.q}
                onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
              />
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={loading}>
              {loading ? "Načítám…" : "Použít filtry"}
            </Button>
            <Button type="button" variant="outline" onClick={handleReset} disabled={loading}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Vymazat filtry
            </Button>
          </div>
          <label className="flex items-center gap-2 text-[length:13px] text-[var(--text-muted)]">
            Záznamů na stránku
            <select
              aria-label="Záznamů na stránku"
              className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:13px] text-[var(--text-primary)]"
              value={draft.pageSize}
              onChange={(event) => {
                const nextSize = Number.parseInt(event.target.value, 10) || 25;
                const nextFilters = { ...draft, pageSize: nextSize };
                setDraft(nextFilters);
                void loadPage(nextFilters, 1);
              }}
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        </div>
      </form>

      {data.items.length === 0 ? (
        <EmptyState
          title="Žádné odpovídající záznamy"
          description="Pro zvolené filtry nebyla nalezena žádná auditní událost."
        />
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)]">
          <table className="w-full text-left text-[length:13px] leading-5">
            <thead className="bg-[var(--surface-muted)]">
              <tr>
                <th className="px-3 py-2 font-semibold">Čas (Praha)</th>
                <th className="px-3 py-2 font-semibold">Oblast</th>
                <th className="px-3 py-2 font-semibold">Akce</th>
                <th className="px-3 py-2 font-semibold">Entita</th>
                <th className="px-3 py-2 font-semibold">Aktér</th>
                <th className="px-3 py-2 text-right font-semibold">Detail</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => {
                const hasPayload = Object.keys(item.payload).length > 0;
                const isExpanded = expandedId === item.id;
                return (
                  <tr
                    key={item.id}
                    className="border-t border-[var(--border)] align-top transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <td className="px-3 py-2.5 whitespace-nowrap text-[var(--text-muted)]">
                      {item.createdAtPrague}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Badge
                        variant="outline"
                        className="border-[var(--border)] bg-[var(--surface)] text-[length:11px] text-[var(--text-primary)]"
                      >
                        {item.categoryLabel}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-[var(--text-primary)]">
                        {item.actionLabel}
                      </div>
                      <div className="text-[length:11px] text-[var(--text-muted)]">
                        {item.action}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div>{item.entityTypeLabel}</div>
                      {item.entityId ? (
                        <div className="max-w-[160px] truncate text-[length:11px] text-[var(--text-muted)]" title={item.entityId}>
                          ID: {item.entityId}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5">
                      <div>{item.actorName ?? "Systém"}</div>
                      {item.actorEmail ? (
                        <div className="text-[length:11px] text-[var(--text-muted)]">
                          {item.actorEmail}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {hasPayload ? (
                        <div className="flex flex-col items-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedId(isExpanded ? null : item.id)}
                          >
                            {isExpanded ? (
                              <>
                                Skrýt
                                <ChevronUp className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                              </>
                            ) : (
                              <>
                                Detail
                                <ChevronDown className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                              </>
                            )}
                          </Button>
                          {isExpanded ? (
                            <pre className="max-h-48 max-w-xs overflow-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-2 text-left text-[length:11px] text-[var(--text-primary)]">
                              {JSON.stringify(item.payload, null, 2)}
                            </pre>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-[length:13px] text-[var(--text-muted)]">
        <div>
          Zobrazeno {fromIndex}–{toIndex} z {data.total} záznamů (stránka {data.page} z{" "}
          {data.totalPages})
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading || data.page <= 1}
            onClick={() => void loadPage(applied, data.page - 1)}
          >
            <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
            Předchozí
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading || data.page >= data.totalPages}
            onClick={() => void loadPage(applied, data.page + 1)}
          >
            Další
            <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
