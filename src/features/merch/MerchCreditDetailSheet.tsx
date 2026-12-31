"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, History, Package, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ErrorState } from "@/components/shared/ErrorState";
import { EmptyState } from "@/components/shared/EmptyState";
import { formatPragueDateTime } from "@/lib/prague-time";
import { MERCH_ORDER_STATUS_LABELS } from "@/features/merch/merch-status";
import type { UserCreditHistoryResult } from "@/features/merch/merch-credits";

export function MerchCreditDetailSheet({
  userId,
  open,
  onOpenChange,
  onAdjusted,
}: {
  userId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdjusted: () => void;
}) {
  const [data, setData] = useState<UserCreditHistoryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [direction, setDirection] = useState<"add" | "subtract">("add");
  const [amountInput, setAmountInput] = useState("");
  const [reason, setReason] = useState("");
  const [allowNegativeBalance, setAllowNegativeBalance] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);

  const fetchHistory = useCallback(async (targetId: string, signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(`/api/v1/merch/admin/credits/${targetId}`, {
        cache: "no-store",
        signal,
      });
      const body = (await response.json().catch(() => null)) as
        | { data?: UserCreditHistoryResult; error?: { message?: string } }
        | null;
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Nepodařilo se načíst historii kreditů.");
      }
      if (!signal?.aborted) {
        setData(body.data);
      }
    } catch (caught: unknown) {
      if (signal?.aborted) {
        return;
      }
      setLoadError(
        caught instanceof Error ? caught.message : "Nepodařilo se načíst historii kreditů.",
      );
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!open || !userId) {
      return;
    }
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) {
        void fetchHistory(userId, controller.signal);
      }
    });
    return () => {
      controller.abort();
    };
  }, [open, userId, fetchHistory]);

  const parsedPositiveAmount = /^\d+$/.test(amountInput.trim())
    ? Number.parseInt(amountInput.trim(), 10)
    : null;
  const computedDelta =
    parsedPositiveAmount !== null && parsedPositiveAmount > 0
      ? direction === "add"
        ? parsedPositiveAmount
        : -parsedPositiveAmount
      : null;
  const previewNextBalance =
    data && computedDelta !== null ? data.user.balance + computedDelta : null;
  const wouldBeNegative = previewNextBalance !== null && previewNextBalance < 0;

  async function handleAdjustSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!userId || !data) {
      return;
    }
    setSubmitError(null);
    setSubmitNotice(null);

    if (computedDelta === null) {
      setSubmitError("Zadejte kladné celé číslo kreditů.");
      return;
    }
    if (!reason.trim()) {
      setSubmitError("Zadejte důvod úpravy kreditů.");
      return;
    }
    if (wouldBeNegative && !allowNegativeBalance) {
      setSubmitError(
        `Výsledný zůstatek by byl záporný (${previewNextBalance} kreditů). Pro korekci zaškrtněte povolení záporného zůstatku.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/v1/merch/credits/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          delta: computedDelta,
          reason: reason.trim(),
          allowNegativeBalance,
        }),
      });
      const body = (await response.json().catch(() => null)) as
        | { data?: { balance: number }; error?: { message?: string } }
        | null;
      if (!response.ok) {
        throw new Error(body?.error?.message ?? "Úpravu kreditů se nepodařilo uložit.");
      }
      setAmountInput("");
      setReason("");
      setAllowNegativeBalance(false);
      setSubmitNotice(
        `Úprava uložena. Nový zůstatek: ${body?.data?.balance ?? previewNextBalance ?? 0} kreditů.`,
      );
      await fetchHistory(userId);
      onAdjusted();
    } catch (caught: unknown) {
      setSubmitError(
        caught instanceof Error ? caught.message : "Úpravu kreditů se nepodařilo uložit.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto bg-[var(--surface)] text-[var(--text-primary)] sm:max-w-xl"
      >
        <SheetHeader className="border-b border-[var(--border)] pb-4">
          <SheetTitle className="text-[length:18px] font-semibold">
            {data?.user.name ?? "Detail kreditů zaměstnance"}
          </SheetTitle>
          <SheetDescription className="text-[length:13px] text-[var(--text-muted)]">
            {data
              ? `${data.user.email} · ${data.user.isActive ? "Aktivní účet" : "Neaktivní účet"}`
              : "Načítání historie pohybů a zůstatku kreditů."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-5 px-4 pb-6">
          {loadError ? <ErrorState message={loadError} /> : null}
          {loading && !data ? (
            <p className="text-[length:14px] text-[var(--text-muted)]">Načítám detail kreditů…</p>
          ) : null}

          {data ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
                <div>
                  <div className="text-[length:12px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                    Aktuální zůstatek
                  </div>
                  <div
                    className={`mt-0.5 text-[length:26px] font-bold ${
                      data.user.balance < 0
                        ? "text-[var(--status-error)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {data.user.balance} kreditů
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {data.user.groups.map((group) => (
                    <Badge
                      key={`${group.category}:${group.code}`}
                      variant="outline"
                      className="border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)]"
                    >
                      {group.name}
                    </Badge>
                  ))}
                </div>
              </div>

              {data.user.isActive ? (
                <form
                  onSubmit={(event) => void handleAdjustSubmit(event)}
                  className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] p-4"
                >
                  <h3 className="text-[length:15px] font-semibold">Rychlá úprava kreditů</h3>
                  {submitError ? <ErrorState message={submitError} /> : null}
                  {submitNotice ? (
                    <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-success-bg)] px-3 py-2 text-[length:13px] text-[var(--status-success)]">
                      {submitNotice}
                    </p>
                  ) : null}

                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Typ úpravy">
                    <Button
                      type="button"
                      variant={direction === "add" ? "default" : "outline"}
                      onClick={() => setDirection("add")}
                    >
                      <ArrowUpRight className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      Přičíst (+)
                    </Button>
                    <Button
                      type="button"
                      variant={direction === "subtract" ? "default" : "outline"}
                      onClick={() => setDirection("subtract")}
                    >
                      <ArrowDownLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      Odečíst (−)
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-[length:13px] font-medium">
                      Počet kreditů
                      <Input
                        inputMode="numeric"
                        placeholder="např. 500"
                        value={amountInput}
                        onChange={(event) => setAmountInput(event.target.value)}
                      />
                    </label>
                    <div className="flex flex-col justify-end text-[length:13px] text-[var(--text-muted)]">
                      {previewNextBalance !== null ? (
                        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2">
                          Zůstatek po úpravě:{" "}
                          <strong
                            className={
                              wouldBeNegative
                                ? "text-[var(--status-error)]"
                                : "text-[var(--text-primary)]"
                            }
                          >
                            {previewNextBalance} kreditů
                          </strong>
                        </div>
                      ) : (
                        <span className="pb-2">Zadejte celé kladné číslo.</span>
                      )}
                    </div>
                  </div>

                  <label className="flex flex-col gap-1 text-[length:13px] font-medium">
                    Důvod úpravy (povinný)
                    <Input
                      placeholder="např. Roční příspěvek 2027 nebo oprava objednávky"
                      value={reason}
                      maxLength={300}
                      onChange={(event) => setReason(event.target.value)}
                    />
                  </label>

                  <label className="flex items-start gap-2 text-[length:13px] text-[var(--text-muted)]">
                    <Checkbox
                      checked={allowNegativeBalance}
                      onChange={(event) => setAllowNegativeBalance(event.target.checked)}
                    />
                    <span>
                      Povolit záporný výsledný zůstatek (výjimečná korekce; výchozí je zakázáno)
                    </span>
                  </label>

                  <div className="flex justify-end">
                    <Button type="submit" disabled={submitting}>
                      {submitting ? "Ukládám…" : "Uložit úpravu"}
                    </Button>
                  </div>
                </form>
              ) : (
                <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-warning-bg)] px-3 py-2 text-[length:13px] text-[var(--status-warning)]">
                  Neaktivnímu účtu nelze upravovat kredity. Historie pohybů zůstává zachována pro audit.
                </p>
              )}

              <section className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                  <h3 className="text-[length:15px] font-semibold">
                    Historie pohybů ({data.entries.length})
                  </h3>
                </div>

                {data.entries.length === 0 ? (
                  <EmptyState
                    title="Žádné pohyby kreditů"
                    description="U tohoto zaměstnance zatím není žádný zápis v kreditovém účtu."
                  />
                ) : (
                  <ul className="flex flex-col gap-2">
                    {data.entries.map((entry) => {
                      const isPositive = entry.delta > 0;
                      return (
                        <li
                          key={entry.id}
                          className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3 text-[length:13px]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <span
                              className={`font-semibold ${
                                isPositive
                                  ? "text-[var(--status-success)]"
                                  : "text-[var(--status-error)]"
                              }`}
                            >
                              {isPositive ? `+${entry.delta}` : entry.delta} kreditů
                            </span>
                            <span className="text-[length:12px] text-[var(--text-muted)]">
                              {formatPragueDateTime(new Date(entry.createdAt))}
                            </span>
                          </div>
                          <p className="mt-1 text-[var(--text-primary)]">{entry.reason}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[length:12px] text-[var(--text-muted)]">
                            <span>Zadal: {entry.createdBy.name}</span>
                            {entry.importBatchId ? (
                              <span className="inline-flex items-center gap-1 rounded bg-[var(--status-info-bg)] px-1.5 py-0.5 text-[var(--status-info)]">
                                <Upload className="h-3 w-3" aria-hidden="true" />
                                Hromadný import
                              </span>
                            ) : null}
                            {entry.orderId ? (
                              <Link
                                href={`/sprava/merch?zalozka=objednavky&q=${encodeURIComponent(entry.orderId)}`}
                                className="inline-flex items-center gap-1 font-medium text-[var(--brand-primary)] underline-offset-4 hover:underline"
                              >
                                <Package className="h-3 w-3" aria-hidden="true" />
                                Objednávka ({entry.orderId.slice(0, 8)}…)
                                {entry.orderStatus
                                  ? ` · ${MERCH_ORDER_STATUS_LABELS[entry.orderStatus] ?? entry.orderStatus}`
                                  : ""}
                              </Link>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
