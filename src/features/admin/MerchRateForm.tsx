"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorState } from "@/components/shared/ErrorState";

export function MerchRateForm({ initialRate }: { initialRate: number }) {
  const [rate, setRate] = useState(String(initialRate));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  return (
    <section className="mt-6 rounded-[var(--radius)] border border-[var(--border)] p-4">
      <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Merch — kurz kreditů</h2>
      <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">
        Doplatek v Kč se počítá jako chybějící kredity × kurz. Kurz musí být kladné celé číslo.
      </p>
      {error ? (
        <div className="mt-3">
          <ErrorState message={error} />
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-[length:14px]">
          Kč za 1 kredit
          <Input value={rate} onChange={(event) => setRate(event.target.value)} />
        </label>
        <Button
          type="button"
          onClick={() => {
            setSaved(false);
            void fetch("/api/v1/merch/settings", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ creditToCzkRate: Number(rate) }),
            })
              .then(async (response) => {
                const body = (await response.json()) as { error?: { message: string } };
                if (!response.ok) {
                  throw new Error(body.error?.message ?? "Kurz se nepodařilo uložit.");
                }
                setError(null);
                setSaved(true);
              })
              .catch((caught: unknown) => {
                setError(caught instanceof Error ? caught.message : "Kurz se nepodařilo uložit.");
              });
          }}
        >
          Uložit kurz
        </Button>
        {saved ? <p className="text-[length:14px] text-[var(--status-success)]">Kurz byl uložen.</p> : null}
      </div>
    </section>
  );
}
