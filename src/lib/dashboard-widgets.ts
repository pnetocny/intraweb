import type { ModuleKey } from "@/lib/module-keys";

export const MANDATORY_WIDGET_KEYS = ["mandatory-reads", "latest-news", "quick-links"] as const;
export const OPTIONAL_WIDGET_KEYS = [
  "attendance-today",
  "calendar-upcoming",
  "people-newcomers",
  "merch-credit",
  "chatbot-entry",
] as const;

export const ALL_WIDGET_KEYS = [...MANDATORY_WIDGET_KEYS, ...OPTIONAL_WIDGET_KEYS] as const;

export type WidgetKey = (typeof ALL_WIDGET_KEYS)[number];

export type DashboardWidget = {
  widgetKey: WidgetKey;
  x: number;
  y: number;
  w: number;
  h: number;
  enabled: boolean;
};

export const WIDGET_MODULE: Record<WidgetKey, ModuleKey> = {
  "mandatory-reads": "news",
  "latest-news": "news",
  "quick-links": "documents",
  "attendance-today": "attendance",
  "calendar-upcoming": "calendar",
  "people-newcomers": "people",
  "merch-credit": "merch",
  "chatbot-entry": "chatbot",
};

export const WIDGET_LABELS: Record<WidgetKey, string> = {
  "mandatory-reads": "Povinné k přečtení",
  "latest-news": "Poslední aktuality",
  "quick-links": "Rychlé odkazy",
  "attendance-today": "Docházka dnes",
  "calendar-upcoming": "Nejbližší události",
  "people-newcomers": "Noví kolegové",
  "merch-credit": "Merch kredit",
  "chatbot-entry": "AI Chatbot",
};

export const DEFAULT_WIDGETS: DashboardWidget[] = [
  { widgetKey: "mandatory-reads", x: 0, y: 0, w: 6, h: 4, enabled: true },
  { widgetKey: "latest-news", x: 6, y: 0, w: 6, h: 4, enabled: true },
  { widgetKey: "quick-links", x: 0, y: 4, w: 4, h: 3, enabled: true },
  { widgetKey: "attendance-today", x: 4, y: 4, w: 4, h: 3, enabled: true },
  { widgetKey: "calendar-upcoming", x: 8, y: 4, w: 4, h: 3, enabled: true },
  { widgetKey: "people-newcomers", x: 0, y: 7, w: 4, h: 3, enabled: true },
  { widgetKey: "merch-credit", x: 4, y: 7, w: 4, h: 3, enabled: true },
  { widgetKey: "chatbot-entry", x: 8, y: 7, w: 4, h: 3, enabled: true },
];

export function isWidgetKey(value: string): value is WidgetKey {
  return (ALL_WIDGET_KEYS as readonly string[]).includes(value);
}

export function isMandatoryWidget(widgetKey: WidgetKey): boolean {
  return (MANDATORY_WIDGET_KEYS as readonly string[]).includes(widgetKey);
}

export function parseWidgets(value: unknown): DashboardWidget[] {
  if (!Array.isArray(value)) {
    return DEFAULT_WIDGETS.map((widget) => ({ ...widget }));
  }
  const parsed: DashboardWidget[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const row = item as Record<string, unknown>;
    if (typeof row.widgetKey !== "string" || !isWidgetKey(row.widgetKey)) {
      continue;
    }
    parsed.push({
      widgetKey: row.widgetKey,
      x: typeof row.x === "number" ? row.x : 0,
      y: typeof row.y === "number" ? row.y : parsed.length,
      w: typeof row.w === "number" ? row.w : 4,
      h: typeof row.h === "number" ? row.h : 3,
      enabled: row.enabled !== false,
    });
  }
  return normalizeWidgets(parsed);
}

export function normalizeWidgets(widgets: DashboardWidget[]): DashboardWidget[] {
  const byKey = new Map<WidgetKey, DashboardWidget>();
  for (const widget of widgets) {
    byKey.set(widget.widgetKey, widget);
  }
  for (const fallback of DEFAULT_WIDGETS) {
    if (!byKey.has(fallback.widgetKey)) {
      byKey.set(fallback.widgetKey, { ...fallback, enabled: isMandatoryWidget(fallback.widgetKey) });
    }
  }
  const merged = ALL_WIDGET_KEYS.map((key) => {
    const widget = byKey.get(key) ?? DEFAULT_WIDGETS.find((item) => item.widgetKey === key)!;
    if (isMandatoryWidget(key)) {
      return { ...widget, enabled: true };
    }
    return widget;
  });
  return merged.sort((left, right) => left.y - right.y || left.x - right.x);
}

export function moveWidget(widgets: DashboardWidget[], widgetKey: WidgetKey, direction: "up" | "down"): DashboardWidget[] {
  const ordered = normalizeWidgets(widgets);
  const index = ordered.findIndex((widget) => widget.widgetKey === widgetKey);
  if (index < 0) {
    return ordered;
  }
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= ordered.length) {
    return ordered;
  }
  const next = [...ordered];
  const current = next[index];
  const swap = next[target];
  if (!current || !swap) {
    return ordered;
  }
  next[index] = swap;
  next[target] = current;
  return next.map((widget, order) => ({ ...widget, y: order, x: 0 }));
}

export function setOptionalWidgetEnabled(
  widgets: DashboardWidget[],
  widgetKey: WidgetKey,
  enabled: boolean,
): DashboardWidget[] {
  return normalizeWidgets(widgets).map((widget) => {
    if (widget.widgetKey !== widgetKey || isMandatoryWidget(widget.widgetKey)) {
      return widget;
    }
    return { ...widget, enabled };
  });
}
