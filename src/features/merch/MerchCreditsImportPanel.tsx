"use client";

import { useMemo, useRef, useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, RotateCcw, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorState } from "@/components/shared/ErrorState";
import type {
  CreditImportMode,
  CreditImportPreviewResult,
  CreditImportRowStatus,
  EvaluatedCreditImportRow,
} from "@/features/merch/merch-credit-import";

type CommitResponseData = {
  importBatchId: string;
  mode: CreditImportMode;
  allowNegativeBalance: boolean;
  summary: CreditImportPreviewResult["summary"];
  appliedCount: number;
  rows: EvaluatedCreditImportRow[];
  protocolCsv: string;
};

const STATUS_LABELS: Record<CreditImportRowStatus, string> = {
  OK: "OK",
  ERROR: "Chyba",
  SKIPPED: "Přeskočeno",
};

function statusBadgeClass(status: CreditImportRowStatus): string {
  if (status === "OK") {
    return "bg-[var(--status-success-bg)] text-[var(--status-success)]";
  }
  if (status === "ERROR") {
    return "bg-[var(--status-error-bg)] text-[var(--status-error)]";
  }
  return "bg-[var(--surface-muted)] text-[var(--text-muted)]";
}

function formatSignedDelta(delta: number | null): string {
  if (delta === null) {
    return "—";
  }
  if (delta > 0) {
    return `+${delta}`;
  }
  return String(delta);
}

export function MerchCreditsImportPanel({
  onCommitted,
}: {
  onCommitted: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [prefilledTemplate, setPrefilledTemplate] = useState(true);
  const [mode, setMode] = useState<CreditImportMode>("DELTA");
  const [allowNegativeBalance, setAllowNegativeBalance] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<CreditImportPreviewResult | null>(null);
  const [committed, setCommitted] = useState<CommitResponseData | null>(null);
  const [statusFilter, setStatusFilter] = useState<"ALL" | CreditImportRowStatus>("ALL");

  const activeSummary = committed ? committed.summary : preview?.summary ?? null;

  const visibleRows = useMemo(() => {
    const rows = committed ? committed.rows : preview?.rows ?? [];
    if (statusFilter === "ALL") {
      return rows;
    }
    return rows.filter((row) => row.status === statusFilter);
  }, [committed, preview, statusFilter]);

  function resetWizard() {
    setSelectedFile(null);
    setPreview(null);
    setCommitted(null);
    setError(null);
    setStatusFilter("ALL");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handlePreview(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setCommitted(null);

    if (!selectedFile) {
      setError("Nejprve vyberte soubor .xlsx nebo .csv.");
      return;
    }

    setLoadingPreview(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("mode", mode);
      formData.append("allowNegativeBalance", allowNegativeBalance ? "true" : "false");

      const response = await fetch("/api/v1/merch/credits/import/preview", {
        method: "POST",
        body: formData,
      });
      const body = (await response.json().catch(() => null)) as
        | { data?: CreditImportPreviewResult; error?: { message?: string } }
        | null;
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Náhled importu se nepodařilo vygenerovat.");
      }
      setPreview(body.data);
      setStatusFilter("ALL");
    } catch (caught: unknown) {
      setPreview(null);
      setError(
        caught instanceof Error ? caught.message : "Náhled importu se nepodařilo vygenerovat.",
      );
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleCommit() {
    if (!preview || committed || committing) {
      return;
    }
    setError(null);
    setCommitting(true);
    try {
      const response = await fetch("/api/v1/merch/credits/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          importBatchId: preview.importBatchId,
          mode: preview.mode,
          allowNegativeBalance: preview.allowNegativeBalance,
          rows: preview.sourceRows,
        }),
      });
      const body = (await response.json().catch(() => null)) as
        | { data?: CommitResponseData; error?: { message?: string } }
        | null;
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Hromadný import se nepodařilo zapsat.");
      }
      setCommitted(body.data);
      setStatusFilter("ALL");
      onCommitted();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Hromadný import se nepodařilo zapsat.");
    } finally {
      setCommitting(false);
    }
  }

  function downloadProtocolCsv() {
    if (!committed) {
      return;
    }
    const blob = new Blob([committed.protocolCsv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `protokol-import-kredity-${committed.importBatchId.slice(0, 8)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const prefilledParam = prefilledTemplate ? "1" : "0";

  return (
    <section className="flex flex-col gap-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-[length:17px] font-semibold">
            <FileSpreadsheet className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
            Hromadný import kreditů (.xlsx / .csv)
          </h3>
          <p className="mt-1 text-[length:13px] text-[var(--text-muted)]">
            Import probíhá ve dvou krocích: nejprve zkontrolujete náhled bez zápisu do databáze a teprve po potvrzení se transakčně zapíší platné řádky.
          </p>
        </div>
        {(preview || committed) ? (
          <Button type="button" variant="outline" size="sm" onClick={resetWizard}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Nový import
          </Button>
        ) : null}
      </div>

      {error ? <ErrorState message={error} /> : null}

      <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[length:14px] font-semibold">1. Šablona tabulky</div>
            <p className="text-[length:12px] text-[var(--text-muted)]">
              Sloupce: <code>email</code> (párování), <code>jmeno</code> (orientační), <code>castka</code> (celé číslo), <code>duvod</code> (např. „Roční příspěvek 2027“).
            </p>
          </div>
          <label className="flex items-center gap-2 text-[length:13px]">
            <Checkbox
              checked={prefilledTemplate}
              onChange={(event) => setPrefilledTemplate(event.target.checked)}
            />
            Předvyplnit aktivními zaměstnanci
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/v1/merch/credits/import/template?format=csv&prefilled=${prefilledParam}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Stáhnout šablonu (.csv)
          </a>
          <a
            href={`/api/v1/merch/credits/import/template?format=xlsx&prefilled=${prefilledParam}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Stáhnout šablonu (.xlsx)
          </a>
        </div>
      </div>

      {!committed ? (
        <form onSubmit={(event) => void handlePreview(event)} className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="text-[length:14px] font-semibold">2. Režim importu a soubor</legend>
            <div className="grid gap-3 md:grid-cols-2">
              <label
                className={`flex cursor-pointer items-start gap-2.5 rounded-[var(--radius)] border p-3 text-[length:13px] ${
                  mode === "DELTA"
                    ? "border-[var(--brand-primary)] bg-[var(--surface-muted)]"
                    : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                <input
                  type="radio"
                  name="credit-import-mode"
                  value="DELTA"
                  checked={mode === "DELTA"}
                  onChange={() => {
                    setMode("DELTA");
                    setPreview(null);
                  }}
                  className="mt-0.5"
                />
                <span>
                  <strong className="block text-[var(--text-primary)]">
                    Přičíst / odečíst od aktuálního zůstatku
                  </strong>
                  <span className="text-[var(--text-muted)]">
                    Např. +500 přičte a −100 odečte od aktuálního stavu zaměstnance.
                  </span>
                </span>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-2.5 rounded-[var(--radius)] border p-3 text-[length:13px] ${
                  mode === "SET_TARGET"
                    ? "border-[var(--brand-primary)] bg-[var(--surface-muted)]"
                    : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                <input
                  type="radio"
                  name="credit-import-mode"
                  value="SET_TARGET"
                  checked={mode === "SET_TARGET"}
                  onChange={() => {
                    setMode("SET_TARGET");
                    setPreview(null);
                  }}
                  className="mt-0.5"
                />
                <span>
                  <strong className="block text-[var(--text-primary)]">
                    Nastavit výsledný cílový zůstatek
                  </strong>
                  <span className="text-[var(--text-muted)]">
                    Systém automaticky spočítá rozdíl (cíl − současný zůstatek).
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <label className="flex items-start gap-2 text-[length:13px] text-[var(--text-muted)]">
            <Checkbox
              checked={allowNegativeBalance}
              onChange={(event) => {
                setAllowNegativeBalance(event.target.checked);
                setPreview(null);
              }}
            />
            <span>Povolit záporný výsledný zůstatek u jednotlivých řádků (výchozí je zakázáno)</span>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              aria-label="Vybrat soubor .xlsx nebo .csv s kredity"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setSelectedFile(file);
                setPreview(null);
                setError(null);
              }}
              className="block max-w-full text-[length:13px] text-[var(--text-primary)] file:mr-3 file:rounded-[var(--radius)] file:border file:border-[var(--border)] file:bg-[var(--surface-muted)] file:px-3 file:py-1.5 file:text-[length:13px] file:font-medium file:text-[var(--text-primary)]"
            />
            <Button type="submit" disabled={!selectedFile || loadingPreview}>
              <Upload className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {loadingPreview ? "Analyzuji soubor…" : "Načíst náhled (bez zápisu)"}
            </Button>
          </div>
        </form>
      ) : null}

      {committed ? (
        <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-success-bg)] p-4 text-[var(--status-success)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[length:15px] font-semibold">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              Import dokončen — zapsáno {committed.appliedCount} pohybů kreditů
            </div>
            <Button type="button" size="sm" variant="outline" onClick={downloadProtocolCsv}>
              <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Stáhnout protokol importu (.csv)
            </Button>
          </div>
          <p className="text-[length:13px]">
            ID dávky: <code>{committed.importBatchId}</code> · Připsáno: +{committed.summary.totalPositive} kreditů · Odečteno: {committed.summary.totalNegative} kreditů · Přeskočeno: {committed.summary.skippedCount} · Chyby: {committed.summary.errorCount}.
          </p>
        </div>
      ) : null}

      {activeSummary ? (
        <div className="flex flex-col gap-3">
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
              <div className="text-[length:12px] text-[var(--text-muted)]">Platné řádky</div>
              <div className="text-[length:20px] font-bold text-[var(--status-success)]">
                {activeSummary.validCount}
              </div>
            </div>
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
              <div className="text-[length:12px] text-[var(--text-muted)]">Chybné řádky</div>
              <div className="text-[length:20px] font-bold text-[var(--status-error)]">
                {activeSummary.errorCount}
              </div>
            </div>
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
              <div className="text-[length:12px] text-[var(--text-muted)]">Přeskočeno</div>
              <div className="text-[length:20px] font-bold text-[var(--text-primary)]">
                {activeSummary.skippedCount}
              </div>
            </div>
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
              <div className="text-[length:12px] text-[var(--text-muted)]">Objem změn</div>
              <div className="text-[length:14px] font-semibold text-[var(--text-primary)]">
                <span className="text-[var(--status-success)]">+{activeSummary.totalPositive}</span>
                {" / "}
                <span className="text-[var(--status-error)]">{activeSummary.totalNegative}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtr náhledu">
              {(
                [
                  { id: "ALL", label: `Vše (${activeSummary.totalRows})` },
                  { id: "OK", label: `OK (${activeSummary.validCount})` },
                  { id: "ERROR", label: `Chyby (${activeSummary.errorCount})` },
                  { id: "SKIPPED", label: `Přeskočeno (${activeSummary.skippedCount})` },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  type="button"
                  size="sm"
                  variant={statusFilter === tab.id ? "default" : "outline"}
                  onClick={() => setStatusFilter(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>

            {preview && !committed ? (
              <Button
                type="button"
                disabled={committing || preview.summary.validCount === 0}
                onClick={() => void handleCommit()}
              >
                {committing
                  ? "Zapisuji kredity…"
                  : `Potvrdit a zapsat (${preview.summary.validCount})`}
              </Button>
            ) : null}
          </div>

          {preview && !committed && preview.summary.errorCount > 0 ? (
            <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-warning-bg)] px-3 py-2 text-[length:13px] text-[var(--status-warning)]">
              Chybné a přeskočené řádky se při potvrzení nezapíší. Server při zápisu znovu ověří aktuální zůstatky přímo v databázové transakci.
            </p>
          ) : null}

          <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
            <table className="w-full text-left text-[length:13px]">
              <thead className="bg-[var(--surface-muted)]">
                <tr>
                  <th className="px-2.5 py-2">Řádek</th>
                  <th className="px-2.5 py-2">Zaměstnanec / E-mail</th>
                  <th className="px-2.5 py-2">Stav</th>
                  <th className="px-2.5 py-2">Současný → Změna → Nový</th>
                  <th className="px-2.5 py-2">Důvod</th>
                  <th className="px-2.5 py-2">Poznámka</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr
                    key={`${row.rowNumber}-${row.email}`}
                    className="border-t border-[var(--border)]"
                  >
                    <td className="px-2.5 py-2 text-[var(--text-muted)]">{row.rowNumber}</td>
                    <td className="px-2.5 py-2">
                      {row.userName ? <div className="font-medium">{row.userName}</div> : null}
                      <div className="text-[length:12px] text-[var(--text-muted)]">{row.email || "—"}</div>
                    </td>
                    <td className="px-2.5 py-2">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[length:12px] font-semibold ${statusBadgeClass(row.status)}`}
                      >
                        {STATUS_LABELS[row.status]}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      {row.currentBalance !== null ? (
                        <span>
                          {row.currentBalance} →{" "}
                          <strong
                            className={
                              (row.delta ?? 0) > 0
                                ? "text-[var(--status-success)]"
                                : (row.delta ?? 0) < 0
                                  ? "text-[var(--status-error)]"
                                  : "text-[var(--text-muted)]"
                            }
                          >
                            {formatSignedDelta(row.delta)}
                          </strong>{" "}
                          → <strong>{row.newBalance ?? "—"}</strong>
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-2.5 py-2">{row.reason || "—"}</td>
                    <td className="px-2.5 py-2 text-[var(--text-muted)]">{row.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}
