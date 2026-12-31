"use client";

import { Suspense, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DASHBOARD_EDITOR_PARAM, isDashboardEditorOpen } from "@/lib/dashboard-editor";
import {
  isMandatoryWidget,
  moveWidget,
  setOptionalWidgetEnabled,
  WIDGET_LABELS,
  type DashboardWidget,
  type WidgetKey,
} from "@/lib/dashboard-widgets";
import { MandatoryReadsEmptyStrip } from "@/features/dashboard/MandatoryReadsWidget";
import { QuickLinksManager, type QuickLinkManageData } from "@/features/dashboard/QuickLinksManager";
import { HeroBanner } from "@/components/shared/HeroBanner";
import type { HomeHeroSettings } from "@/lib/home-settings";

const COL_SPAN: Record<number, string> = {
  3: "md:col-span-3",
  4: "md:col-span-4",
  6: "md:col-span-6",
  8: "md:col-span-8",
  12: "md:col-span-12",
};

function widgetSpanClass(widget: DashboardWidget): string {
  if (widget.widgetKey === "mandatory-reads" || widget.widgetKey === "latest-news") {
    return COL_SPAN[12] ?? "md:col-span-12";
  }
  return COL_SPAN[widget.w] ?? "md:col-span-4";
}

export function DashboardBoard(props: {
  initialWidgets: DashboardWidget[];
  visibleKeys: WidgetKey[];
  cards: Partial<Record<WidgetKey, ReactNode>>;
  showMandatoryEmptyStrip: boolean;
  quickLinksManage: QuickLinkManageData;
  homeHero?: HomeHeroSettings | null;
}) {
  return (
    <Suspense fallback={<DashboardBoardFallback />}>
      <DashboardBoardInner {...props} />
    </Suspense>
  );
}

function DashboardBoardFallback() {
  return (
    <div className="grid gap-4 md:grid-cols-12">
      <div className="h-40 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] md:col-span-12" />
    </div>
  );
}

function DashboardBoardInner({
  initialWidgets,
  visibleKeys,
  cards,
  showMandatoryEmptyStrip,
  quickLinksManage,
  homeHero,
}: {
  initialWidgets: DashboardWidget[];
  visibleKeys: WidgetKey[];
  cards: Partial<Record<WidgetKey, ReactNode>>;
  showMandatoryEmptyStrip: boolean;
  quickLinksManage: QuickLinkManageData;
  homeHero?: HomeHeroSettings | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const editorOpen = isDashboardEditorOpen(searchParams.get(DASHBOARD_EDITOR_PARAM));
  const [widgets, setWidgets] = useState(initialWidgets);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setEditorOpen(open: boolean) {
    const params = new URLSearchParams(searchParams.toString());
    if (open) {
      params.set(DASHBOARD_EDITOR_PARAM, "1");
    } else {
      params.delete(DASHBOARD_EDITOR_PARAM);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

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
  const gridWidgets = widgets.filter((widget) => {
    if (!widget.enabled || !visible.has(widget.widgetKey) || !cards[widget.widgetKey]) {
      return false;
    }
    if (widget.widgetKey === "mandatory-reads" && showMandatoryEmptyStrip) {
      return false;
    }
    return true;
  });

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {homeHero?.url ? (
        <HeroBanner
          src={homeHero.url}
          heightPx={homeHero.heightPx}
          position={homeHero.position}
          alt={homeHero.alt}
          title={homeHero.title}
          subtitle={homeHero.subtitle}
        />
      ) : null}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[length:28px] font-[650] leading-9 text-[var(--text-primary)]">Domů</h1>
          <p className="mt-2 max-w-[var(--article-max)] text-[length:16px] leading-6 text-[var(--text-muted)]">
            Aktuality, povinné zprávy a rychlé odkazy na jednom místě.
          </p>
        </div>
      </header>
      {showMandatoryEmptyStrip ? <MandatoryReadsEmptyStrip /> : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        {gridWidgets.map((widget) => (
          <section
            key={widget.widgetKey}
            className={
              widget.widgetKey === "mandatory-reads"
                ? widgetSpanClass(widget)
                : `rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4 ${widgetSpanClass(widget)}`
            }
          >
            {cards[widget.widgetKey]}
          </section>
        ))}
      </div>
      <Sheet open={editorOpen} onOpenChange={setEditorOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto bg-[var(--surface)] sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Uspořádání widgetů</SheetTitle>
            <SheetDescription>
              Povinné widgety lze jen přesunout. Volitelné můžete zapnout, vypnout a přeskládat tlačítky Nahoru a Dolů.
            </SheetDescription>
          </SheetHeader>
          <ul className="flex flex-col gap-2 px-4 pb-4">
            {widgets
              .filter((widget) => visible.has(widget.widgetKey))
              .map((widget) => (
                <li
                  key={widget.widgetKey}
                  className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2"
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
          {saving ? <p className="px-4 pb-4 text-[length:12px] text-[var(--text-muted)]">Ukládám rozložení…</p> : null}
          {error ? <p className="px-4 pb-4 text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
          <QuickLinksManager initial={quickLinksManage} />
        </SheetContent>
      </Sheet>
    </div>
  );
}
