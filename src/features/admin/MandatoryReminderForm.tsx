"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function MandatoryReminderForm({ initialMinutes }: { initialMinutes: number }) {
  const [minutes, setMinutes] = useState(String(initialMinutes));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/v1/admin/news-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mandatoryReminderMinutes: Number(minutes) }),
      });
      const body = (await response.json()) as { error?: { message: string } };
      if (!response.ok) {
        setError(body.error?.message ?? "Interval se nepodařilo uložit.");
        return;
      }
      setSaved(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="mb-6 flex max-w-md flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Label htmlFor="mandatory-reminder">Interval opakovaného připomenutí povinné zprávy (minuty)</Label>
      <Input
        id="mandatory-reminder"
        type="number"
        min={0}
        max={1440}
        value={minutes}
        onChange={(event) => setMinutes(event.target.value)}
      />
      <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
        Povolený rozsah 0–1440. Hodnota 0 znamená neopakovat po odložení v rámci dne. Výchozí je 60 minut.
      </p>
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      {saved ? <p className="text-[length:14px] text-[var(--status-success)]">Interval byl uložen.</p> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Ukládám…" : "Uložit interval"}
      </Button>
    </form>
  );
}
