"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Download, FileCheck2, Info, Save, ShieldCheck } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import type {
  AuditExportDataset,
  AuditRetentionSettings,
  RecentAuditExportRow,
} from "@/features/audit/audit-service";

const EXPORT_CARDS: Array<{
  dataset: AuditExportDataset;
  title: string;
  description: string;
}> = [
  {
    dataset: "read-receipts",
    title: "Potvrzení o přečtení povinných aktualit",
    description:
      "Verze článku, název, jméno, e-mail, divize, lokace, čas potvrzení (Europe/Prague), hash IP a User-Agent.",
  },
  {
    dataset: "form-submissions",
    title: "Vyplněné žádosti a formuláře",
    description:
      "Název formuláře, stav workflow, řešitel, datum a strukturovaná odpověď. U anonymních formulářů vždy bez identity respondenta.",
  },
  {
    dataset: "merch",
    title: "Kredity, objednávky a mzdové souhlasy",
    description:
      "Objednávky merche včetně času a verze souhlasu se srážkou ze mzdy a kompletní pohyby kreditového účtu.",
  },
  {
    dataset: "audit-log",
    title: "Kompletní aplikační AuditLog",
    description:
      "Všechny auditní události s českými popisky akcí a entit, aktérem, časem v Europe/Prague a JSON detailem.",
  },
];

function formatMonthsHint(months: number): string {
  if (!Number.isFinite(months) || months < 1) {
    return "Zadejte celé číslo 1–600";
  }
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (years === 0) {
    return `${months} měs.`;
  }
  if (rem === 0) {
    return years === 1 ? "1 rok" : years >= 2 && years <= 4 ? `${years} roky` : `${years} let`;
  }
  return `${years} r. ${rem} měs.`;
}

export function AuditArchiveAndRetention({
  initialRetention,
  recentExports,
}: {
  initialRetention: AuditRetentionSettings;
  recentExports: RecentAuditExportRow[];
}) {
  const router = useRouter();
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [readReceiptMonths, setReadReceiptMonths] = useState(
    String(initialRetention.readReceiptMonths),
  );
  const [formSubmissionMonths, setFormSubmissionMonths] = useState(
    String(initialRetention.formSubmissionMonths),
  );
  const [merchMonths, setMerchMonths] = useState(String(initialRetention.merchMonths));
  const [auditLogMonths, setAuditLogMonths] = useState(String(initialRetention.auditLogMonths));
  const [savingRetention, setSavingRetention] = useState(false);
  const [retentionError, setRetentionError] = useState<string | null>(null);
  const [retentionNotice, setRetentionNotice] = useState<string | null>(null);

  function rangeQuery(): string {
    const params = new URLSearchParams();
    if (fromDate) {
      params.set("from", fromDate);
    }
    if (toDate) {
      params.set("to", toDate);
    }
    return params.toString();
  }

  function applyPreset(preset: "30d" | "year" | "all") {
    if (preset === "all") {
      setFromDate("");
      setToDate("");
      return;
    }
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    if (preset === "year") {
      setFromDate(`${now.getFullYear()}-01-01`);
      setToDate(todayStr);
      return;
    }
    const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    setFromDate(`${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`);
    setToDate(todayStr);
  }

  async function handleSaveRetention(event: React.FormEvent) {
    event.preventDefault();
    setRetentionError(null);
    setRetentionNotice(null);

    const payload = {
      readReceiptMonths: Number.parseInt(readReceiptMonths, 10),
      formSubmissionMonths: Number.parseInt(formSubmissionMonths, 10),
      merchMonths: Number.parseInt(merchMonths, 10),
      auditLogMonths: Number.parseInt(auditLogMonths, 10),
    };

    if (Object.values(payload).some((val) => !Number.isInteger(val) || val < 1 || val > 600)) {
      setRetentionError("Všechny doby uchovávání musí být celá čísla v rozmezí 1 až 600 měsíců.");
      return;
    }

    setSavingRetention(true);
    try {
      const response = await fetch("/api/v1/admin/audit/retention", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string } }
        | null;
      if (!response.ok) {
        throw new Error(body?.error?.message ?? "Retenční politiku se nepodařilo uložit.");
      }
      setRetentionNotice("Retenční politika byla uložena.");
      router.refresh();
    } catch (caught: unknown) {
      setRetentionError(
        caught instanceof Error ? caught.message : "Retenční politiku se nepodařilo uložit.",
      );
    } finally {
      setSavingRetention(false);
    }
  }

  const periodQs = rangeQuery();
  const archiveHref = periodQs
    ? `/api/v1/admin/audit/archive?${periodQs}`
    : "/api/v1/admin/audit/archive";

  return (
    <div className="flex flex-col gap-6">
      <div
        role="status"
        className="flex items-start gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-info-bg)] p-4 text-[length:14px] text-[var(--status-info)]"
      >
        <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p>
          <strong>Záznamy se nikdy nemažou automaticky.</strong> Před případným ručním úklidem
          starých dat si stáhněte archivní balíček. Důkazní tabulky (potvrzení o přečtení, žádosti,
          objednávky a kreditový účet) jsou chráněny proti nechtěnému smazání uživatele.
        </p>
      </div>

      <section className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-[length:18px] font-semibold">
              <Archive className="h-5 w-5 text-[var(--brand-primary)]" aria-hidden="true" />
              Důkazní exporty a kompletní archivní balíček
            </h2>
            <p className="mt-1 text-[length:13px] text-[var(--text-muted)]">
              Vyberte období (volitelné — bez omezení se exportuje celá historie). Každé stažení je
              zaznamenáno v auditním logu.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" variant="outline" onClick={() => applyPreset("30d")}>
              Posledních 30 dní
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => applyPreset("year")}>
              Letošní rok
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => applyPreset("all")}>
              Celé období
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-[length:13px] font-medium">
            Období od
            <Input
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-[length:13px] font-medium">
            Období do
            <Input
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </label>
          <div className="flex items-end sm:col-span-2">
            <a
              href={archiveHref}
              className={buttonVariants({ variant: "default", className: "w-full sm:w-auto" })}
            >
              <ShieldCheck className="mr-2 h-4 w-4" aria-hidden="true" />
              Stáhnout kompletní archivní balíček (.zip)
            </a>
          </div>
        </div>

        <p className="text-[length:12px] text-[var(--text-muted)]">
          Archivní balíček <code>.zip</code> obsahuje všechny 4 důkazní oblasti v samostatných CSV
          souborech (UTF-8 BOM, oddělovač <code>;</code>, čas v <code>Europe/Prague</code>) a{" "}
          <code>manifest.json</code> se SHA-256 kontrolními součty pro ověření neporušenosti.
        </p>

        <div className="grid gap-3 md:grid-cols-2">
          {EXPORT_CARDS.map((card) => {
            const baseQs = periodQs
              ? `dataset=${card.dataset}&${periodQs}`
              : `dataset=${card.dataset}`;
            return (
              <div
                key={card.dataset}
                className="flex flex-col justify-between gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5"
              >
                <div>
                  <h3 className="flex items-center gap-1.5 text-[length:15px] font-semibold">
                    <FileCheck2 className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                    {card.title}
                  </h3>
                  <p className="mt-1 text-[length:13px] text-[var(--text-muted)]">
                    {card.description}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`/api/v1/admin/audit/export?${baseQs}&format=csv`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Stáhnout CSV
                  </a>
                  <a
                    href={`/api/v1/admin/audit/export?${baseQs}&format=jsonl`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Stáhnout JSONL
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div>
          <h2 className="text-[length:18px] font-semibold">Retenční politika (plán uchovávání)</h2>
          <p className="mt-1 text-[length:13px] text-[var(--text-muted)]">
            Doporučené doby uchovávání v měsících pro interní směrnice a archivní manifest. Hodnoty
            slouží k plánování zálohování — systém podle nich záznamy nikdy automaticky nemaže.
          </p>
        </div>

        {retentionError ? <ErrorState message={retentionError} /> : null}
        {retentionNotice ? (
          <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-success-bg)] px-3 py-2 text-[length:13px] text-[var(--status-success)]">
            {retentionNotice}
          </p>
        ) : null}

        <form onSubmit={(event) => void handleSaveRetention(event)} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[length:13px] font-medium">
              Potvrzení o přečtení povinných aktualit (měsíce)
              <Input
                type="number"
                min={1}
                max={600}
                value={readReceiptMonths}
                onChange={(event) => setReadReceiptMonths(event.target.value)}
              />
              <span className="text-[length:12px] font-normal text-[var(--text-muted)]">
                Výchozí: 60 měsíců (5 let) · aktuálně{" "}
                {formatMonthsHint(Number.parseInt(readReceiptMonths, 10))}
              </span>
            </label>

            <label className="flex flex-col gap-1 text-[length:13px] font-medium">
              Odeslané formuláře a žádosti (měsíce)
              <Input
                type="number"
                min={1}
                max={600}
                value={formSubmissionMonths}
                onChange={(event) => setFormSubmissionMonths(event.target.value)}
              />
              <span className="text-[length:12px] font-normal text-[var(--text-muted)]">
                Výchozí: 60 měsíců (5 let) · aktuálně{" "}
                {formatMonthsHint(Number.parseInt(formSubmissionMonths, 10))}
              </span>
            </label>

            <label className="flex flex-col gap-1 text-[length:13px] font-medium">
              Kredity, objednávky a mzdové souhlasy (měsíce)
              <Input
                type="number"
                min={1}
                max={600}
                value={merchMonths}
                onChange={(event) => setMerchMonths(event.target.value)}
              />
              <span className="text-[length:12px] font-normal text-[var(--text-muted)]">
                Výchozí: 120 měsíců (10 let) · aktuálně{" "}
                {formatMonthsHint(Number.parseInt(merchMonths, 10))}
              </span>
            </label>

            <label className="flex flex-col gap-1 text-[length:13px] font-medium">
              Obecný aplikační AuditLog (měsíce)
              <Input
                type="number"
                min={1}
                max={600}
                value={auditLogMonths}
                onChange={(event) => setAuditLogMonths(event.target.value)}
              />
              <span className="text-[length:12px] font-normal text-[var(--text-muted)]">
                Výchozí: 36 měsíců (3 roky) · aktuálně{" "}
                {formatMonthsHint(Number.parseInt(auditLogMonths, 10))}
              </span>
            </label>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={savingRetention}>
              <Save className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {savingRetention ? "Ukládám…" : "Uložit retenční politiku"}
            </Button>
          </div>
        </form>
      </section>

      <section className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div>
          <h2 className="text-[length:18px] font-semibold">
            Poslední provedené exporty a archivy
          </h2>
          <p className="mt-0.5 text-[length:13px] text-[var(--text-muted)]">
            Přehled zálohování a stažených důkazních výstupů z auditního logu.
          </p>
        </div>

        {recentExports.length === 0 ? (
          <EmptyState
            title="Zatím nebyl stažen žádný archiv"
            description="Po stažení prvního CSV/JSONL exportu nebo kompletního .zip balíčku se zde zobrazí historie."
          />
        ) : (
          <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
            <table className="w-full text-left text-[length:13px]">
              <thead className="bg-[var(--surface-muted)]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Kdy (Praha)</th>
                  <th className="px-3 py-2 font-semibold">Kdo</th>
                  <th className="px-3 py-2 font-semibold">Typ balíčku</th>
                  <th className="px-3 py-2 font-semibold">Období</th>
                  <th className="px-3 py-2 font-semibold">Rozsah</th>
                </tr>
              </thead>
              <tbody>
                {recentExports.map((row) => (
                  <tr key={row.id} className="border-t border-[var(--border)]">
                    <td className="px-3 py-2 whitespace-nowrap text-[var(--text-muted)]">
                      {row.createdAtPrague}
                    </td>
                    <td className="px-3 py-2">
                      <div>{row.actorName}</div>
                      {row.actorEmail ? (
                        <div className="text-[length:11px] text-[var(--text-muted)]">
                          {row.actorEmail}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-medium">{row.packageLabel}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-[var(--text-muted)]">
                      {row.periodLabel}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-[var(--text-muted)]">
                      {row.recordSummary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
