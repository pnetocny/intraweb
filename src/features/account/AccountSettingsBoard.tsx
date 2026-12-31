"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, LayoutDashboard, Monitor, Moon, Palette, RotateCcw, Sun, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { QuickLinksManager, type QuickLinkManageData } from "@/features/dashboard/QuickLinksManager";
import { persistThemeChoice } from "@/lib/theme-client";
import type { ThemePreference } from "@/lib/theme";
import {
  isMandatoryWidget,
  moveWidget,
  setOptionalWidgetEnabled,
  WIDGET_LABELS,
  type DashboardWidget,
  type WidgetKey,
} from "@/lib/dashboard-widgets";

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  description: string;
}> = [
  { value: "light", label: "Světlý", description: "Světlé pozadí pro běžné denní světlo." },
  { value: "dark", label: "Tmavý", description: "Tmavé pozadí šetrné k očím." },
  { value: "default", label: "Podle výchozího", description: "Přebírá výchozí motiv intranetu nebo systému." },
];

function ThemeIcon({ value }: { value: ThemePreference }) {
  if (value === "light") {
    return <Sun className="size-4" aria-hidden />;
  }
  if (value === "dark") {
    return <Moon className="size-4" aria-hidden />;
  }
  return <Monitor className="size-4" aria-hidden />;
}

export function AccountSettingsBoard({
  initialTheme,
  initialNotifications,
  initialHideReadNews,
  dashboardEnabled,
  newsEnabled,
  initialWidgets,
  visibleWidgetKeys,
  initialHasCustomLayout,
  quickLinksManage,
}: {
  initialTheme: ThemePreference;
  initialNotifications: boolean;
  initialHideReadNews: boolean;
  dashboardEnabled: boolean;
  newsEnabled: boolean;
  initialWidgets: DashboardWidget[];
  visibleWidgetKeys: WidgetKey[];
  initialHasCustomLayout: boolean;
  quickLinksManage: QuickLinkManageData;
}) {
  const router = useRouter();
  const [theme, setTheme] = useState<ThemePreference>(initialTheme);
  const [notifications, setNotifications] = useState(initialNotifications);
  const [hideReadNews, setHideReadNews] = useState(initialHideReadNews);
  const [prefsStatus, setPrefsStatus] = useState<string | null>(null);
  const [prefsError, setPrefsError] = useState<string | null>(null);

  const [widgets, setWidgets] = useState<DashboardWidget[]>(initialWidgets);
  const [hasCustomLayout, setHasCustomLayout] = useState(initialHasCustomLayout);
  const [layoutPending, setLayoutPending] = useState(false);
  const [layoutStatus, setLayoutStatus] = useState<string | null>(null);
  const [layoutError, setLayoutError] = useState<string | null>(null);

  const visibleSet = new Set(visibleWidgetKeys);
  const editableWidgets = widgets.filter((widget) => visibleSet.has(widget.widgetKey));

  async function patchMe(payload: {
    themePreference?: ThemePreference;
    inAppNotificationsEnabled?: boolean;
    hideReadNewsOnHome?: boolean;
  }) {
    setPrefsError(null);
    setPrefsStatus(null);
    if (payload.themePreference) {
      persistThemeChoice(payload.themePreference);
    }
    const response = await fetch("/api/v1/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const body = (await response.json()) as { error?: { message: string } };
      setPrefsError(body.error?.message ?? "Nastavení se nepodařilo uložit.");
      return;
    }
    setPrefsStatus("Změna byla uložena.");
    router.refresh();
  }

  async function saveWidgets(next: DashboardWidget[]) {
    setWidgets(next);
    setLayoutPending(true);
    setLayoutError(null);
    setLayoutStatus(null);
    try {
      const response = await fetch("/api/v1/dashboard", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ widgets: next }),
      });
      const body = (await response.json()) as { data?: DashboardWidget[]; error?: { message: string } };
      if (!response.ok) {
        setLayoutError(body.error?.message ?? "Rozložení nástěnky se nepodařilo uložit.");
        return;
      }
      if (body.data) {
        setWidgets(body.data);
      }
      setHasCustomLayout(true);
      setLayoutStatus("Rozložení domovské stránky bylo uloženo.");
      router.refresh();
    } finally {
      setLayoutPending(false);
    }
  }

  async function resetWidgets() {
    setLayoutPending(true);
    setLayoutError(null);
    setLayoutStatus(null);
    try {
      const response = await fetch("/api/v1/dashboard", { method: "DELETE" });
      const body = (await response.json()) as { data?: DashboardWidget[]; error?: { message: string } };
      if (!response.ok) {
        setLayoutError(body.error?.message ?? "Výchozí rozložení se nepodařilo obnovit.");
        return;
      }
      if (body.data) {
        setWidgets(body.data);
      }
      setHasCustomLayout(false);
      setLayoutStatus("Obnoveno výchozí firemní rozložení.");
      router.refresh();
    } finally {
      setLayoutPending(false);
    }
  }

  return (
    <div className="flex max-w-[var(--article-max)] flex-col gap-6">
      <nav aria-label="Sekce uživatelského nastavení" className="flex flex-wrap gap-2">
        <a
          href="#vzhled"
          className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-[length:13px] font-semibold text-[var(--text-primary)] hover:border-[var(--brand-primary)]"
        >
          Vzhled
        </a>
        <a
          href="#nastenka"
          className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-[length:13px] font-semibold text-[var(--text-primary)] hover:border-[var(--brand-primary)]"
        >
          Domovská stránka
        </a>
        <a
          href="#notifikace"
          className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-[length:13px] font-semibold text-[var(--text-primary)] hover:border-[var(--brand-primary)]"
        >
          Notifikace
        </a>
        <a
          href="#ucet"
          className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-[length:13px] font-semibold text-[var(--text-primary)] hover:border-[var(--brand-primary)]"
        >
          Souhrn účtu
        </a>
      </nav>

      {prefsError ? (
        <p role="alert" className="text-[length:14px] text-[var(--status-danger)]">
          {prefsError}
        </p>
      ) : null}
      {prefsStatus ? (
        <p role="status" className="text-[length:14px] text-[var(--status-success)]">
          {prefsStatus}
        </p>
      ) : null}

      <section
        id="vzhled"
        className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
      >
        <div className="flex items-center gap-2">
          <Palette className="size-5 text-[var(--brand-primary)]" aria-hidden />
          <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Vzhled</h2>
        </div>
        <p className="text-[length:14px] text-[var(--text-muted)]">
          Volba motivu se projeví okamžitě a uloží k vašemu účtu.
        </p>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Barevný motiv">
          {THEME_OPTIONS.map((option) => {
            const active = theme === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setTheme(option.value);
                  void patchMe({ themePreference: option.value });
                }}
                className={`flex flex-col items-start gap-1 rounded-[var(--radius)] border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                  active
                    ? "border-[var(--brand-primary)] bg-[var(--prose-highlight-primary)]"
                    : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]"
                }`}
              >
                <span className="inline-flex items-center gap-2 text-[length:14px] font-semibold text-[var(--text-primary)]">
                  <ThemeIcon value={option.value} />
                  {option.label}
                </span>
                <span className="text-[length:12px] leading-4 text-[var(--text-muted)]">{option.description}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section
        id="nastenka"
        className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
      >
        <div className="flex items-center gap-2">
          <LayoutDashboard className="size-5 text-[var(--brand-primary)]" aria-hidden />
          <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">
            Domovská stránka (Nástěnka)
          </h2>
        </div>

        <label className="flex items-start justify-between gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
          <span className="flex flex-col gap-0.5">
            <span className="text-[length:14px] font-semibold text-[var(--text-primary)]">
              Skrýt již přečtené aktuality na domovské stránce
            </span>
            <span className="text-[length:12px] leading-4 text-[var(--text-muted)]">
              Po otevření nepovinné aktuality se článek skryje z přehledu Poslední aktuality na Domů. Povinné zprávy
              zůstávají řízené potvrzením přečtení.
            </span>
          </span>
          <Switch
            checked={hideReadNews}
            onCheckedChange={(checked) => {
              const next = Boolean(checked);
              setHideReadNews(next);
              void patchMe({ hideReadNewsOnHome: next });
            }}
          />
        </label>

        {dashboardEnabled ? (
          <>
            <div className="flex flex-col gap-3 border-t border-[var(--border)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[length:16px] font-semibold text-[var(--text-primary)]">
                    Uspořádání widgetů
                  </h3>
                  <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
                    Povinné widgety lze jen přesunout. Volitelné můžete zapnout, vypnout a přeskládat.
                  </p>
                </div>
                {hasCustomLayout ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={layoutPending}
                    onClick={() => void resetWidgets()}
                  >
                    <RotateCcw className="size-4" aria-hidden />
                    Obnovit výchozí rozložení
                  </Button>
                ) : null}
              </div>

              <ul className="flex flex-col gap-2">
                {editableWidgets.map((widget, index) => (
                  <li
                    key={widget.widgetKey}
                    className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2"
                  >
                    <span className="min-w-0 flex-1 text-[length:14px] text-[var(--text-primary)]">
                      {WIDGET_LABELS[widget.widgetKey]}
                    </span>
                    {isMandatoryWidget(widget.widgetKey) ? (
                      <span className="text-[length:12px] text-[var(--text-muted)]">Povinný</span>
                    ) : (
                      <label className="flex items-center gap-2 text-[length:12px] text-[var(--text-muted)]">
                        Zobrazit
                        <Switch
                          checked={widget.enabled}
                          disabled={layoutPending}
                          onCheckedChange={(checked) => {
                            void saveWidgets(setOptionalWidgetEnabled(widgets, widget.widgetKey, Boolean(checked)));
                          }}
                        />
                      </label>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={layoutPending || index === 0}
                      onClick={() => void saveWidgets(moveWidget(widgets, widget.widgetKey, "up"))}
                    >
                      ↑ Nahoru
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={layoutPending || index === editableWidgets.length - 1}
                      onClick={() => void saveWidgets(moveWidget(widgets, widget.widgetKey, "down"))}
                    >
                      ↓ Dolů
                    </Button>
                  </li>
                ))}
              </ul>
              {layoutStatus ? (
                <p role="status" className="text-[length:13px] text-[var(--status-success)]">
                  {layoutStatus}
                </p>
              ) : null}
              {layoutError ? (
                <p role="alert" className="text-[length:13px] text-[var(--status-danger)]">
                  {layoutError}
                </p>
              ) : null}
            </div>

            <div className="-mx-4">
              <QuickLinksManager initial={quickLinksManage} />
            </div>
          </>
        ) : (
          <p className="text-[length:13px] text-[var(--text-muted)]">Modul Domů je momentálně vypnutý.</p>
        )}
      </section>

      <section
        id="notifikace"
        className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
      >
        <div className="flex items-center gap-2">
          <Bell className="size-5 text-[var(--brand-primary)]" aria-hidden />
          <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Notifikace</h2>
        </div>
        <label className="flex items-center justify-between gap-4 text-[length:14px] text-[var(--text-primary)]">
          <span>
            <span className="block font-medium">In-app notifikace</span>
            <span className="block text-[length:12px] text-[var(--text-muted)]">
              Zobrazovat upozornění na nové události v horní liště.
            </span>
          </span>
          <Switch
            checked={notifications}
            onCheckedChange={(checked) => {
              const next = Boolean(checked);
              setNotifications(next);
              void patchMe({ inAppNotificationsEnabled: next });
            }}
          />
        </label>
      </section>

      <section
        id="ucet"
        className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
      >
        <div className="flex items-center gap-2">
          <UserRound className="size-5 text-[var(--brand-primary)]" aria-hidden />
          <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">
            Povinné zprávy a souhrn účtu
          </h2>
        </div>
        <p className="text-[length:14px] text-[var(--text-muted)]">
          Základní informace o vašem profilu, přiřazených skupinách a povinném čtení najdete na následujících stránkách.
        </p>
        <div className="flex flex-wrap gap-4 pt-1">
          <Link
            href="/profil"
            className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
          >
            Moje údaje
          </Link>
          {newsEnabled ? (
            <Link
              href="/aktuality/povinne"
              className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
            >
              Povinné zprávy
            </Link>
          ) : null}
        </div>
      </section>
    </div>
  );
}
