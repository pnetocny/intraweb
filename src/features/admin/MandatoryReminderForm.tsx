"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_MANDATORY_COUNTDOWN_SECONDS,
  MAX_MANDATORY_COUNTDOWN_SECONDS,
  MIN_MANDATORY_COUNTDOWN_SECONDS,
} from "@/lib/mandatory-snooze";

export function MandatoryReminderForm({
  initialMinutes,
  initialCountdownSeconds = DEFAULT_MANDATORY_COUNTDOWN_SECONDS,
}: {
  initialMinutes: number;
  initialCountdownSeconds?: number;
}) {
  const router = useRouter();
  const [minutes, setMinutes] = useState(String(initialMinutes));
  const [countdownSeconds, setCountdownSeconds] = useState(String(initialCountdownSeconds));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    setError(null);
    setSaved(false);

    const parsedMinutes = Number(minutes);
    if (!minutes.trim() || !Number.isInteger(parsedMinutes) || parsedMinutes < 0 || parsedMinutes > 1440) {
      setError("Interval připomenutí musí být celé číslo od 0 do 1440 minut.");
      return;
    }

    const parsedCountdown = Number(countdownSeconds);
    if (
      !countdownSeconds.trim() ||
      !Number.isInteger(parsedCountdown) ||
      parsedCountdown < MIN_MANDATORY_COUNTDOWN_SECONDS ||
      parsedCountdown > MAX_MANDATORY_COUNTDOWN_SECONDS
    ) {
      setError(
        `Odpočet před možností odložit musí být celé číslo od ${MIN_MANDATORY_COUNTDOWN_SECONDS} do ${MAX_MANDATORY_COUNTDOWN_SECONDS} sekund.`,
      );
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/v1/admin/news-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mandatoryReminderMinutes: parsedMinutes,
          mandatoryModalCountdownSeconds: parsedCountdown,
        }),
      });
      const body = (await response.json()) as { error?: { message: string } };
      if (!response.ok) {
        setError(body.error?.message ?? "Nastavení se nepodařilo uložit.");
        return;
      }
      setSaved(true);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      noValidate
      className="mb-6 flex max-w-lg flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="mandatory-reminder">Interval opakovaného připomenutí povinné zprávy (minuty)</Label>
        <Input
          id="mandatory-reminder"
          type="number"
          min={0}
          max={1440}
          step={1}
          value={minutes}
          onChange={(event) => setMinutes(event.target.value)}
        />
        <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
          Povolený rozsah 0–1440. Hodnota 0 znamená neopakovat po odložení v rámci dne. Výchozí je 60 minut.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="mandatory-countdown">
          Odpočet před možností odložit povinnou zprávu (sekundy)
        </Label>
        <Input
          id="mandatory-countdown"
          type="number"
          min={MIN_MANDATORY_COUNTDOWN_SECONDS}
          max={MAX_MANDATORY_COUNTDOWN_SECONDS}
          step={1}
          value={countdownSeconds}
          onChange={(event) => setCountdownSeconds(event.target.value)}
        />
        <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
          Povolený rozsah {MIN_MANDATORY_COUNTDOWN_SECONDS}–{MAX_MANDATORY_COUNTDOWN_SECONDS} sekund. Výchozí je 10 sekund.
        </p>
      </div>

      {error ? (
        <p role="alert" className="text-[length:14px] text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="text-[length:14px] text-[var(--status-success)]">
          Nastavení povinného čtení bylo uloženo.
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Ukládám…" : "Uložit nastavení"}
      </Button>
    </form>
  );
}
