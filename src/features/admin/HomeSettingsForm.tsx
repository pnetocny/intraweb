"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { HeroImageField, type HeroFieldValue } from "@/components/shared/HeroImageField";
import {
  DEFAULT_WIDGETS,
  isMandatoryWidget,
  moveWidget,
  setOptionalWidgetEnabled,
  WIDGET_LABELS,
  type DashboardWidget,
} from "@/lib/dashboard-widgets";
import {
  HERO_HEIGHT_MAX,
  HERO_HEIGHT_MIN,
  HOME_HERO_ENTITY_ID,
  LATEST_NEWS_LIMIT_MAX,
  LATEST_NEWS_LIMIT_MIN,
} from "@/lib/hero-config";
import {
  MAX_MANDATORY_COUNTDOWN_SECONDS,
  MIN_MANDATORY_COUNTDOWN_SECONDS,
} from "@/lib/mandatory-snooze";
import type { AdminHomeSettingsData } from "@/lib/home-settings";

export function HomeSettingsForm({ initial }: { initial: AdminHomeSettingsData }) {
  const router = useRouter();
  const [hero, setHero] = useState<HeroFieldValue>({
    mediaId: initial.hero.mediaId,
    heightPx: initial.hero.heightPx,
    position: initial.hero.position,
    alt: initial.hero.alt ?? "",
    title: initial.hero.title ?? "",
    subtitle: initial.hero.subtitle ?? "",
  });
  const [latestNewsLimit, setLatestNewsLimit] = useState(String(initial.latestNewsLimit));
  const [countdownSeconds, setCountdownSeconds] = useState(String(initial.mandatoryModalCountdownSeconds));
  const [widgets, setWidgets] = useState<DashboardWidget[]>(initial.globalWidgets);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    setError(null);
    setSaved(false);

    const parsedLimit = Number(latestNewsLimit);
    if (
      !latestNewsLimit.trim() ||
      !Number.isInteger(parsedLimit) ||
      parsedLimit < LATEST_NEWS_LIMIT_MIN ||
      parsedLimit > LATEST_NEWS_LIMIT_MAX
    ) {
      setError(`Počet posledních aktualit musí být celé číslo od ${LATEST_NEWS_LIMIT_MIN} do ${LATEST_NEWS_LIMIT_MAX}.`);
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

    if (hero.heightPx < HERO_HEIGHT_MIN || hero.heightPx > HERO_HEIGHT_MAX) {
      setError(`Výška hero banneru musí být celé číslo od ${HERO_HEIGHT_MIN} do ${HERO_HEIGHT_MAX} px.`);
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/v1/admin/home-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          heroMediaId: hero.mediaId,
          heroHeightPx: hero.heightPx,
          heroPosition: hero.position,
          heroAlt: hero.alt.trim() || null,
          heroTitle: hero.title?.trim() || null,
          heroSubtitle: hero.subtitle?.trim() || null,
          latestNewsLimit: parsedLimit,
          globalWidgets: widgets,
          mandatoryModalCountdownSeconds: parsedCountdown,
        }),
      });
      const payload = (await response.json()) as {
        data?: AdminHomeSettingsData;
        error?: { message: string };
      };
      if (!response.ok) {
        setError(payload.error?.message ?? "Nastavení domovské stránky se nepodařilo uložit.");
        return;
      }
      if (payload.data) {
        setWidgets(payload.data.globalWidgets);
        setLatestNewsLimit(String(payload.data.latestNewsLimit));
        setCountdownSeconds(String(payload.data.mandatoryModalCountdownSeconds));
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
      className="flex max-w-[var(--article-max)] flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <HeroImageField
        entityType="DASHBOARD_WIDGET"
        entityId={HOME_HERO_ENTITY_ID}
        value={hero}
        onChange={setHero}
        showOverlayTextFields
        heading="Úvodní horizontální obrázek na Domů"
        idPrefix="home-hero"
      />

      <p className="text-[length:13px] text-[var(--text-muted)]">
        Chcete nastavit header obrázek i pro další sekce hlavního menu (Aktuality, Stránky, Dokumenty, Lidé, Docházka,
        Kalendář, Merch…)?{" "}
        <Link
          href="/nastaveni/vzhled#hlavicky-sekci"
          className="font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Otevřít nastavení úvodních obrázků sekcí ve Vzhledu
        </Link>
        .
      </p>

      <section className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">Poslední aktuality na Domů</h2>
        <div className="flex max-w-xs flex-col gap-1.5">
          <Label htmlFor="home-latest-news-limit">Počet zobrazených posledních aktualit</Label>
          <Input
            id="home-latest-news-limit"
            type="number"
            min={LATEST_NEWS_LIMIT_MIN}
            max={LATEST_NEWS_LIMIT_MAX}
            step={1}
            value={latestNewsLimit}
            onChange={(event) => setLatestNewsLimit(event.target.value)}
          />
          <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
            Povolený rozsah {LATEST_NEWS_LIMIT_MIN}–{LATEST_NEWS_LIMIT_MAX}, výchozí je 6 (3 karty na řádek na desktopu).
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">
              Globální výchozí pořadí modulů na Domů
            </h2>
            <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
              Platí pro všechny uživatele, kteří si neuložili vlastní uspořádání. Povinné widgety nelze vypnout.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setWidgets(DEFAULT_WIDGETS.map((widget) => ({ ...widget })))}
          >
            Obnovit výchozí pořadí
          </Button>
        </div>

        <ul className="flex flex-col gap-2">
          {widgets.map((widget, index) => (
            <li
              key={widget.widgetKey}
              className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2"
            >
              <span className="min-w-0 flex-1 text-[length:14px] font-medium text-[var(--text-primary)]">
                {index + 1}. {WIDGET_LABELS[widget.widgetKey]}
              </span>
              {isMandatoryWidget(widget.widgetKey) ? (
                <span className="text-[length:12px] text-[var(--text-muted)]">Povinný</span>
              ) : (
                <label className="flex items-center gap-2 text-[length:12px] text-[var(--text-muted)]">
                  Zobrazit
                  <Switch
                    checked={widget.enabled}
                    onCheckedChange={(checked) => {
                      setWidgets((current) =>
                        setOptionalWidgetEnabled(current, widget.widgetKey, Boolean(checked)),
                      );
                    }}
                  />
                </label>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={index === 0}
                onClick={() => setWidgets((current) => moveWidget(current, widget.widgetKey, "up"))}
              >
                ↑ Nahoru
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={index === widgets.length - 1}
                onClick={() => setWidgets((current) => moveWidget(current, widget.widgetKey, "down"))}
              >
                ↓ Dolů
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">
            Časování modalu povinného čtení
          </h2>
          <Link
            href="/nastaveni/povinne-cteni"
            className="text-[length:13px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
          >
            Otevřít nastavení povinného čtení
          </Link>
        </div>
        <div className="flex max-w-sm flex-col gap-1.5">
          <Label htmlFor="home-mandatory-countdown">
            Odpočet před možností odložit povinnou zprávu (sekundy)
          </Label>
          <Input
            id="home-mandatory-countdown"
            type="number"
            min={MIN_MANDATORY_COUNTDOWN_SECONDS}
            max={MAX_MANDATORY_COUNTDOWN_SECONDS}
            step={1}
            value={countdownSeconds}
            onChange={(event) => setCountdownSeconds(event.target.value)}
          />
          <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
            Povolený rozsah {MIN_MANDATORY_COUNTDOWN_SECONDS}–{MAX_MANDATORY_COUNTDOWN_SECONDS} sekund, výchozí je 10 s.
            Interval opakovaného připomenutí ({initial.mandatoryReminderMinutes} min) upravíte v sekci Povinné čtení.
          </p>
        </div>
      </section>

      {error ? (
        <p role="alert" className="text-[length:14px] text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="text-[length:14px] text-[var(--status-success)]">
          Nastavení domovské stránky bylo uloženo.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Ukládám…" : "Uložit nastavení domovské stránky"}
        </Button>
        <Link
          href="/"
          className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
        >
          Zobrazit Domů
        </Link>
      </div>
    </form>
  );
}
