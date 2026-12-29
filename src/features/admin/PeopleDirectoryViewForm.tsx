"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/shared/ErrorState";
import type { PeopleDirectoryView } from "@/lib/people-directory";

export function PeopleDirectoryViewForm({ initialView }: { initialView: PeopleDirectoryView }) {
  const router = useRouter();
  const [view, setView] = useState<PeopleDirectoryView>(initialView);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <section className="mt-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
      <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Výchozí zobrazení adresáře</h2>
      <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">
        Určuje, zda se `/lide` otevře jako tabulka, nebo jako karty. Uživatel si pohled může na stránce přepnout.
      </p>
      {error ? (
        <div className="mt-3">
          <ErrorState message={error.message} requestId={error.requestId} />
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-[length:14px] text-[var(--text-primary)]">
          Výchozí pohled
          <select
            className="mt-1 h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
            value={view}
            onChange={(event) => setView(event.target.value === "table" ? "table" : "cards")}
          >
            <option value="table">Tabulka</option>
            <option value="cards">Karty</option>
          </select>
        </label>
        <Button
          type="button"
          disabled={pending}
          onClick={() => {
            setPending(true);
            setError(null);
            void fetch("/api/v1/admin/people-settings", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ directoryView: view }),
            })
              .then(async (response) => {
                const body = (await response.json()) as {
                  data?: { directoryView: PeopleDirectoryView };
                  error?: { message: string; requestId: string };
                };
                if (!response.ok || !body.data) {
                  throw Object.assign(new Error(body.error?.message ?? "Nastavení se nepodařilo uložit."), {
                    requestId: body.error?.requestId,
                  });
                }
                setView(body.data.directoryView);
                router.refresh();
              })
              .catch((caught: unknown) => {
                const requestId =
                  caught && typeof caught === "object" && "requestId" in caught && typeof caught.requestId === "string"
                    ? caught.requestId
                    : undefined;
                setError({
                  message: caught instanceof Error ? caught.message : "Nastavení se nepodařilo uložit.",
                  requestId,
                });
              })
              .finally(() => setPending(false));
          }}
        >
          Uložit výchozí zobrazení
        </Button>
      </div>
    </section>
  );
}
