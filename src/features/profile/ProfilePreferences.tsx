"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { persistThemeChoice } from "@/lib/theme-client";
import type { ThemePreference } from "@/lib/theme";

export function ProfilePreferences({
  initialTheme,
  initialNotifications,
}: {
  initialTheme: ThemePreference;
  initialNotifications: boolean;
}) {
  const [theme, setTheme] = useState<ThemePreference>(initialTheme);
  const [notifications, setNotifications] = useState(initialNotifications);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(nextTheme: ThemePreference, nextNotifications: boolean) {
    setError(null);
    setSaved(false);
    persistThemeChoice(nextTheme);
    const response = await fetch("/api/v1/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        themePreference: nextTheme,
        inAppNotificationsEnabled: nextNotifications,
      }),
    });
    if (!response.ok) {
      const body = (await response.json()) as { error?: { message: string } };
      setError(body.error?.message ?? "Předvolby se nepodařilo uložit.");
      return;
    }
    setSaved(true);
  }

  return (
    <section className="mt-6 flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
      <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Předvolby</h2>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-[length:14px] font-medium text-[var(--text-primary)]">Motiv</legend>
        {(
          [
            ["light", "Světlý"],
            ["dark", "Tmavý"],
            ["default", "Podle výchozího"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex items-center gap-2 text-[length:14px] text-[var(--text-primary)]">
            <input
              type="radio"
              name="theme"
              checked={theme === value}
              onChange={() => {
                setTheme(value);
                void save(value, notifications);
              }}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center justify-between gap-2 text-[length:14px] text-[var(--text-primary)]">
        In-app notifikace
        <Switch
          checked={notifications}
          onCheckedChange={(checked) => {
            const next = Boolean(checked);
            setNotifications(next);
            void save(theme, next);
          }}
        />
      </label>
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      {saved ? <p className="text-[length:14px] text-[var(--status-success)]">Předvolby byly uloženy.</p> : null}
      <Button type="button" variant="outline" onClick={() => void save(theme, notifications)}>
        Uložit předvolby
      </Button>
    </section>
  );
}
