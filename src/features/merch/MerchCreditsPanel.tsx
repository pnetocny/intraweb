"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, Search, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { MerchCreditDetailSheet } from "@/features/merch/MerchCreditDetailSheet";
import { MerchCreditsImportPanel } from "@/features/merch/MerchCreditsImportPanel";
import type { CreditBalanceRow } from "@/features/merch/merch-credits";

type GroupOption = {
  category: string;
  code: string;
  name: string;
};

type SortKey = "name-asc" | "name-desc" | "balance-desc" | "balance-asc";

export function MerchCreditsPanel({
  credits,
  creditToCzkRate,
  isAdmin,
  groupOptions,
}: {
  credits: CreditBalanceRow[];
  creditToCzkRate: number;
  isAdmin: boolean;
  groupOptions: GroupOption[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rate, setRate] = useState(String(creditToCzkRate));
  const [includeArchivedPayroll, setIncludeArchivedPayroll] = useState(false);

  const [query, setQuery] = useState("");
  const [division, setDivision] = useState("");
  const [location, setLocation] = useState("");
  const [position, setPosition] = useState("");
  const [onlyActive, setOnlyActive] = useState(true);
  const [sortBy, setSortBy] = useState<SortKey>("name-asc");
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const divisions = useMemo(
    () => groupOptions.filter((group) => group.category === "division"),
    [groupOptions],
  );
  const locations = useMemo(
    () => groupOptions.filter((group) => group.category === "location"),
    [groupOptions],
  );
  const positions = useMemo(
    () => groupOptions.filter((group) => group.category === "position"),
    [groupOptions],
  );

  const filteredCredits = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("cs-CZ");
    return credits
      .filter((row) => {
        if (onlyActive && !row.isActive) {
          return false;
        }
        if (
          normalizedQuery &&
          !`${row.name} ${row.email}`.toLocaleLowerCase("cs-CZ").includes(normalizedQuery)
        ) {
          return false;
        }
        if (
          division &&
          !row.groups.some((group) => group.category === "division" && group.code === division)
        ) {
          return false;
        }
        if (
          location &&
          !row.groups.some((group) => group.category === "location" && group.code === location)
        ) {
          return false;
        }
        if (
          position &&
          !row.groups.some((group) => group.category === "position" && group.code === position)
        ) {
          return false;
        }
        return true;
      })
      .sort((left, right) => {
        if (sortBy === "name-desc") {
          return right.name.localeCompare(left.name, "cs");
        }
        if (sortBy === "balance-desc") {
          if (right.balance !== left.balance) {
            return right.balance - left.balance;
          }
          return left.name.localeCompare(right.name, "cs");
        }
        if (sortBy === "balance-asc") {
          if (left.balance !== right.balance) {
            return left.balance - right.balance;
          }
          return left.name.localeCompare(right.name, "cs");
        }
        return left.name.localeCompare(right.name, "cs");
      });
  }, [credits, onlyActive, query, division, location, position, sortBy]);

  const totalBalance = useMemo(
    () => filteredCredits.reduce((sum, row) => sum + row.balance, 0),
    [filteredCredits],
  );

  const exportHref = useMemo(() => {
    const params = new URLSearchParams();
    if (!onlyActive) {
      params.set("aktivni", "0");
    }
    if (query.trim()) {
      params.set("q", query.trim());
    }
    if (division) {
      params.set("divize", division);
    }
    if (location) {
      params.set("lokace", location);
    }
    if (position) {
      params.set("pozice", position);
    }
    const qs = params.toString();
    return qs ? `/api/v1/merch/admin/credits/export?${qs}` : "/api/v1/merch/admin/credits/export";
  }, [onlyActive, query, division, location, position]);

  async function handleSaveRate() {
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/v1/merch/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creditToCzkRate: Number(rate) }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string } }
        | null;
      if (!response.ok) {
        throw new Error(body?.error?.message ?? "Kurz se nepodařilo uložit.");
      }
      setNotice("Kurz kreditů byl uložen.");
      router.refresh();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Kurz se nepodařilo uložit.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {error ? <ErrorState message={error} /> : null}
      {notice ? (
        <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-success-bg)] px-3 py-2 text-[length:14px] text-[var(--status-success)]">
          {notice}
        </p>
      ) : null}

      {isAdmin ? (
        <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
          <h2 className="text-[length:18px] font-semibold">Kurz kreditů a mzdový export</h2>
          <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">
            Doplatek v Kč = chybějící kredity × kurz. Výchozí hodnota je 1.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="text-[length:14px]">
              Kč za 1 kredit
              <Input value={rate} onChange={(event) => setRate(event.target.value)} />
            </label>
            <Button type="button" onClick={() => void handleSaveRate()}>
              Uložit kurz
            </Button>
          </div>
          <label className="mt-3 flex items-center gap-2 text-[length:14px]">
            <Checkbox
              checked={includeArchivedPayroll}
              onChange={(event) => setIncludeArchivedPayroll(event.target.checked)}
            />
            Zahrnout i archivované vyřízené objednávky
          </label>
          <a
            href={`/api/v1/merch/orders/export-payroll${includeArchivedPayroll ? "?archivovane=1" : ""}`}
            className="mt-3 inline-block text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
          >
            Export pro mzdovou účtárnu (.csv)
          </a>
        </section>
      ) : null}

      <section className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[length:18px] font-semibold">Kredity zaměstnanců</h2>
            <p className="mt-0.5 text-[length:13px] text-[var(--text-muted)]">
              Zobrazeno {filteredCredits.length} z {credits.length} účtů · součet zůstatků:{" "}
              <strong className="text-[var(--text-primary)]">{totalBalance} kreditů</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={exportHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Export zůstatků (.csv)
            </a>
            <Button
              type="button"
              size="sm"
              variant={showBulkImport ? "default" : "outline"}
              onClick={() => setShowBulkImport((current) => !current)}
            >
              <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {showBulkImport ? "Skrýt hromadný import" : "Hromadný import (.xlsx / .csv)"}
            </Button>
          </div>
        </div>

        {showBulkImport ? (
          <MerchCreditsImportPanel onCommitted={() => router.refresh()} />
        ) : null}

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search
              className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <Input
              aria-label="Hledat zaměstnance podle jména nebo e-mailu"
              placeholder="Hledat podle jména nebo e-mailu…"
              className="pl-8"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <select
            aria-label="Filtrovat podle divize"
            className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:13px] text-[var(--text-primary)]"
            value={division}
            onChange={(event) => setDivision(event.target.value)}
          >
            <option value="">Všechny divize</option>
            {divisions.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrovat podle pobočky"
            className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:13px] text-[var(--text-primary)]"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
          >
            <option value="">Všechny pobočky</option>
            {locations.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrovat podle role"
            className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:13px] text-[var(--text-primary)]"
            value={position}
            onChange={(event) => setPosition(event.target.value)}
          >
            <option value="">Všechny role</option>
            {positions.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-[length:13px]">
            <Checkbox
              checked={onlyActive}
              onChange={(event) => setOnlyActive(event.target.checked)}
            />
            Jen aktivní zaměstnanci
          </label>

          <div className="flex items-center gap-2">
            <SlidersHorizontal
              className="h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <select
              aria-label="Řazení zaměstnanců"
              className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:13px] text-[var(--text-primary)]"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as SortKey)}
            >
              <option value="name-asc">Jméno (A–Z)</option>
              <option value="name-desc">Jméno (Z–A)</option>
              <option value="balance-desc">Zůstatek (od nejvyššího)</option>
              <option value="balance-asc">Zůstatek (od nejnižšího)</option>
            </select>
          </div>
        </div>

        {filteredCredits.length === 0 ? (
          <EmptyState
            title="Žádní odpovídající zaměstnanci"
            description="Upravte vyhledávání nebo filtry divize, pobočky a role."
          />
        ) : (
          <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
            <table className="w-full text-left text-[length:14px]">
              <thead className="bg-[var(--surface-muted)]">
                <tr>
                  <th className="px-3 py-2">Zaměstnanec</th>
                  <th className="px-3 py-2">Skupiny</th>
                  <th className="px-3 py-2 text-right">Zůstatek</th>
                  <th className="px-3 py-2 text-right">Akce</th>
                </tr>
              </thead>
              <tbody>
                {filteredCredits.map((row) => (
                  <tr
                    key={row.id}
                    className="border-t border-[var(--border)] transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-2 font-medium">
                        <span>{row.name}</span>
                        {!row.isActive ? (
                          <Badge
                            variant="outline"
                            className="border-[var(--border)] bg-[var(--surface-muted)] text-[length:11px] text-[var(--text-muted)]"
                          >
                            Neaktivní
                          </Badge>
                        ) : null}
                      </div>
                      <div className="text-[length:12px] text-[var(--text-muted)]">{row.email}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {row.groups.length === 0 ? (
                          <span className="text-[length:12px] text-[var(--text-muted)]">—</span>
                        ) : (
                          row.groups.map((group) => (
                            <Badge
                              key={`${row.id}-${group.category}-${group.code}`}
                              variant="outline"
                              className="border-[var(--border)] bg-[var(--surface)] text-[length:11px] text-[var(--text-primary)]"
                            >
                              {group.name}
                            </Badge>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          row.balance < 0
                            ? "text-[var(--status-error)]"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        {row.balance} kreditů
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedUserId(row.id)}
                      >
                        Detail a úprava
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <MerchCreditDetailSheet
        key={selectedUserId ?? "closed"}
        userId={selectedUserId}
        open={selectedUserId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedUserId(null);
          }
        }}
        onAdjusted={() => router.refresh()}
      />
    </div>
  );
}
