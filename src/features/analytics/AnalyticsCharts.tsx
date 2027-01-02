"use client";

import { useState } from "react";
import type {
  AnalyticsDeviceItem,
  AnalyticsTimeSeriesPoint,
} from "@/features/analytics/analytics-service";

export function formatDurationCs(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) {
    return `${safe} s`;
  }
  const minutes = Math.floor(safe / 60);
  const rem = safe % 60;
  if (minutes < 60) {
    return rem > 0 ? `${minutes} min ${rem} s` : `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const remMin = minutes % 60;
  return remMin > 0 ? `${hours} h ${remMin} min` : `${hours} h`;
}

export function TimeSeriesChart({ points }: { points: AnalyticsTimeSeriesPoint[] }) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <p className="py-8 text-center text-[length:14px] text-[var(--text-muted)]">
        V tomto období zatím nejsou zaznamenána žádná zobrazení.
      </p>
    );
  }

  const maxViews = Math.max(1, ...points.map((p) => p.views));
  const width = 760;
  const height = 240;
  const padLeft = 42;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 34;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const stepX = points.length > 1 ? plotWidth / points.length : plotWidth;
  const barWidth = Math.max(3, Math.min(28, stepX * 0.62));

  const yTicks = [0, Math.ceil(maxViews / 2), maxViews];

  const userLinePoints = points
    .map((point, index) => {
      const cx = padLeft + index * stepX + stepX / 2;
      const cy = padTop + plotHeight - (point.uniqueUsers / maxViews) * plotHeight;
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(" ");

  const labelStep = Math.max(1, Math.ceil(points.length / 8));
  const activePoint = hoveredIndex !== null ? points[hoveredIndex] ?? null : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-4 text-[length:13px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block size-3 rounded-[2px] bg-[var(--chart-1)]"
              aria-hidden
            />
            Zobrazení stránek
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-0.5 w-4 rounded-full bg-[var(--chart-3)]"
              aria-hidden
            />
            Unikátní uživatelé
          </span>
        </div>
        <div
          aria-live="polite"
          className="min-h-[20px] text-[length:13px] font-medium text-[var(--text-primary)]"
        >
          {activePoint ? (
            <span>
              {activePoint.label} — {activePoint.views} zobrazení, {activePoint.uniqueUsers}{" "}
              uživatelů, {activePoint.sessions} relací
            </span>
          ) : (
            <span className="text-[var(--text-muted)]">
              Najeďte myší na den pro podrobnosti
            </span>
          )}
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Vývoj návštěvnosti a unikátních uživatelů v čase"
          className="h-auto min-w-[480px] w-full"
        >
          {yTicks.map((tick) => {
            const y = padTop + plotHeight - (tick / maxViews) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--border)"
                  strokeDasharray={tick === 0 ? undefined : "3 3"}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="var(--text-muted)"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {points.map((point, index) => {
            const barHeight = (point.views / maxViews) * plotHeight;
            const x = padLeft + index * stepX + (stepX - barWidth) / 2;
            const y = padTop + plotHeight - barHeight;
            const isActive = hoveredIndex === index;
            const showLabel = index % labelStep === 0 || index === points.length - 1;
            return (
              <g
                key={point.date}
                onMouseEnter={() => setHoveredIndex(index)}
                onMouseLeave={() => setHoveredIndex(null)}
                onFocus={() => setHoveredIndex(index)}
                onBlur={() => setHoveredIndex(null)}
                tabIndex={0}
                role="graphics-symbol"
                aria-label={`${point.label}: ${point.views} zobrazení, ${point.uniqueUsers} unikátních uživatelů`}
                className="cursor-pointer outline-none"
              >
                <rect
                  x={padLeft + index * stepX}
                  y={padTop}
                  width={Math.max(1, stepX)}
                  height={plotHeight}
                  fill="transparent"
                />
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={Math.max(point.views > 0 ? 2 : 0, barHeight)}
                  rx="2"
                  fill={isActive ? "var(--brand-accent)" : "var(--chart-1)"}
                  opacity={isActive ? 1 : 0.85}
                >
                  <title>
                    {`${point.label}: ${point.views} zobrazení, ${point.uniqueUsers} uživatelů, ${point.sessions} relací`}
                  </title>
                </rect>
                {showLabel ? (
                  <text
                    x={padLeft + index * stepX + stepX / 2}
                    y={height - 10}
                    textAnchor="middle"
                    fontSize="11"
                    fill="var(--text-muted)"
                  >
                    {point.label}
                  </text>
                ) : null}
              </g>
            );
          })}

          {points.length > 1 ? (
            <polyline
              fill="none"
              stroke="var(--chart-3)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={userLinePoints}
              pointerEvents="none"
            />
          ) : null}

          {points.map((point, index) => {
            if (points.length > 45 && hoveredIndex !== index) {
              return null;
            }
            const cx = padLeft + index * stepX + stepX / 2;
            const cy = padTop + plotHeight - (point.uniqueUsers / maxViews) * plotHeight;
            return (
              <circle
                key={`u-${point.date}`}
                cx={cx}
                cy={cy}
                r={hoveredIndex === index ? 4.5 : 2.8}
                fill="var(--chart-3)"
                stroke="var(--surface-raised)"
                strokeWidth="1.5"
                pointerEvents="none"
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}

const DEVICE_BAR_CLASS: Record<AnalyticsDeviceItem["device"], string> = {
  desktop: "bg-[var(--chart-1)]",
  tablet: "bg-[var(--chart-2)]",
  mobile: "bg-[var(--chart-3)]",
  unknown: "bg-[var(--chart-4)]",
};

export function DeviceBreakdownChart({ items }: { items: AnalyticsDeviceItem[] }) {
  const total = items.reduce((sum, item) => sum + item.views, 0);

  return (
    <div className="flex flex-col gap-4">
      <div
        className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
        role="img"
        aria-label="Podíl návštěv podle zařízení"
      >
        {total > 0 ? (
          items
            .filter((item) => item.views > 0)
            .map((item) => (
              <div
                key={item.device}
                className={`${DEVICE_BAR_CLASS[item.device]} h-full transition-all`}
                style={{ width: `${Math.max(2, (item.views / total) * 100)}%` }}
                title={`${item.label}: ${item.views} (${item.sharePct} %)`}
              />
            ))
        ) : null}
      </div>

      <ul className="flex flex-col gap-2.5">
        {items.map((item) => (
          <li key={item.device} className="flex items-center justify-between gap-3 text-[length:14px]">
            <span className="inline-flex items-center gap-2 text-[var(--text-primary)]">
              <span
                className={`inline-block size-3 rounded-[2px] ${DEVICE_BAR_CLASS[item.device]}`}
                aria-hidden
              />
              <span className="font-medium">{item.label}</span>
            </span>
            <span className="tabular-nums text-[var(--text-muted)]">
              <strong className="font-semibold text-[var(--text-primary)]">{item.views}</strong>{" "}
              ({item.sharePct} %)
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
