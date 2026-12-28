"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  isMandatoryWidget,
  moveWidget,
  setOptionalWidgetEnabled,
  WIDGET_LABELS,
  type DashboardWidget,
  type WidgetKey,
} from "@/lib/dashboard-widgets";

export function DashboardBoard({
  initialWidgets,
  visibleKeys,
  cards,
}: {
  initialWidgets: DashboardWidget[];
  visibleKeys: WidgetKey[];
  cards: Partial<Record<WidgetKey, ReactNode>>;
}) {
  const [widgets, setWidgets] = useState(initialWidgets);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function persist(next: DashboardWidget[]) {
    setWidgets(next);
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/dashboard", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ widgets: next }),
      });
      const body = (await response.json()) as { error?: { message: string } };
      if (!response.ok) {
        setError(body.error?.message ?? "Rozložení se nepodařilo uložit.");
      }
    } finally {
      setSaving(false);
    }
  }

  const visible = new Set(visibleKeys);

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
        <p className="text-[length:14px] font-medium text-[var(--text-primary)]">Uspořádání widgetů</p>
        <p className="mt-1 text-[length:12px] text-[var(--text-muted)]">
          Povinné widgety lze jen přesunout. Volitelné můžete zapnout, vypnout a přeskládat tlačítky Nahoru a Dolů.
        </p>
        <ul className="mt-3 flex flex-col gap-2">
          {widgets
            .filter((widget) => visible.has(widget.widgetKey))
            .map((widget) => (
              <li
                key={widget.widgetKey}
                className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
              >
                <span className="flex-1 text-[length:14px] text-[var(--text-primary)]">{WIDGET_LABELS[widget.widgetKey]}</span>
                {isMandatoryWidget(widget.widgetKey) ? (
                  <span className="text-[length:12px] text-[var(--text-muted)]">Povinný</span>
                ) : (
                  <label className="flex items-center gap-2 text-[length:12px] text-[var(--text-muted)]">
                    Zobrazit
                    <Switch
                      checked={widget.enabled}
                      onCheckedChange={(checked) => {
                        void persist(setOptionalWidgetEnabled(widgets, widget.widgetKey, Boolean(checked)));
                      }}
                    />
                  </label>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void persist(moveWidget(widgets, widget.widgetKey, "up"))}
                >
                  Nahoru
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void persist(moveWidget(widgets, widget.widgetKey, "down"))}
                >
                  Dolů
                </Button>
              </li>
            ))}
        </ul>
        {saving ? <p className="mt-2 text-[length:12px] text-[var(--text-muted)]">Ukládám rozložení…</p> : null}
        {error ? <p className="mt-2 text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {widgets
          .filter((widget) => widget.enabled && visible.has(widget.widgetKey))
          .map((widget) => (
            <section
              key={widget.widgetKey}
              className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
            >
              {cards[widget.widgetKey]}
            </section>
          ))}
      </div>
    </div>
  );
}
