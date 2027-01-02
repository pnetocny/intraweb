"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Bot,
  Clock,
  Download,
  Eye,
  FileDown,
  FileText,
  MousePointerClick,
  Search,
  ShieldCheck,
  Users,
  Vote,
  AlertTriangle,
} from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";
import type {
  AnalyticsGroupActivity,
  AnalyticsPageStat,
  AnalyticsReport,
} from "@/features/analytics/analytics-service";
import type {
  AnalyticsDeviceFilter,
  AnalyticsRange,
} from "@/features/analytics/analytics-sanitize";
import {
  DeviceBreakdownChart,
  formatDurationCs,
  TimeSeriesChart,
} from "@/features/analytics/AnalyticsCharts";

type TabKey = "overview" | "pages" | "flows" | "tools";

const RANGE_OPTIONS: Array<{ value: AnalyticsRange; label: string }> = [
  { value: "7d", label: "7 dní" },
  { value: "30d", label: "30 dní" },
  { value: "90d", label: "90 dní" },
  { value: "365d", label: "Rok" },
];

const DEVICE_OPTIONS: Array<{ value: AnalyticsDeviceFilter; label: string }> = [
  { value: "all", label: "Vše" },
  { value: "desktop", label: "Desktop" },
  { value: "mobile", label: "Mobil" },
];

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: "overview", label: "Přehled" },
  { key: "pages", label: "Stránky a čtenost" },
  { key: "flows", label: "Toky a klikání" },
  { key: "tools", label: "Nástroje a týmy" },
];

function KpiCard({
  label,
  value,
  sublabel,
  icon: Icon,
}: {
  label: string;
  value: string;
  sublabel?: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}) {
  return (
    <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[length:13px] font-medium leading-5 text-[var(--text-muted)]">
          {label}
        </span>
        <Icon className="size-4 shrink-0 text-[var(--brand-primary)]" aria-hidden />
      </div>
      <p className="mt-2 text-[length:26px] font-semibold leading-8 tabular-nums text-[var(--text-primary)]">
        {value}
      </p>
      {sublabel ? (
        <p className="mt-1 text-[length:12px] leading-4 text-[var(--text-muted)]">{sublabel}</p>
      ) : null}
    </div>
  );
}

function PagesTable({ rows }: { rows: AnalyticsPageStat[] }) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title="Žádná zobrazení stránek"
        description="Pro zvolené období a filtr zařízení zatím nejsou k dispozici žádné návštěvy."
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)]">
      <table className="w-full min-w-[600px] border-collapse text-left text-[length:14px]">
        <thead>
          <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[length:12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            <th className="px-4 py-2.5">Stránka</th>
            <th className="px-4 py-2.5 text-right">Zobrazení</th>
            <th className="px-4 py-2.5 text-right">Unikátní uživatelé</th>
            <th className="px-4 py-2.5 text-right">Prům. doba</th>
            <th className="px-4 py-2.5 text-right">Okamžitý odchod</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          {rows.map((row) => (
            <tr key={row.path} className="hover:bg-[var(--surface-muted)]/50">
              <td className="px-4 py-2.5">
                <Link
                  href={row.path}
                  className="font-medium text-[var(--text-primary)] underline-offset-4 hover:text-[var(--brand-primary)] hover:underline"
                >
                  {row.title}
                </Link>
                <div className="truncate text-[length:12px] text-[var(--text-muted)]">{row.path}</div>
              </td>
              <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-[var(--text-primary)]">
                {row.views}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-primary)]">
                {row.uniqueUsers}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                {formatDurationCs(row.avgDurationSeconds)}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                {row.bounceRatePct} %
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GroupActivitySection({
  title,
  entityLabel,
  rows,
  hiddenCount,
  threshold,
}: {
  title: string;
  entityLabel: string;
  rows: AnalyticsGroupActivity[];
  hiddenCount: number;
  threshold: number;
}) {
  return (
    <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
          {title}
        </h2>
        <Badge variant="outline" className="text-[length:12px]">
          Práh soukromí: ≥ {threshold} aktivní uživatelé
        </Badge>
      </div>
      <p className="mt-1 text-[length:13px] leading-5 text-[var(--text-muted)]">
        Skupiny s méně než {threshold} aktivními uživateli v období se z důvodu ochrany soukromí
        nezobrazují.
        {hiddenCount > 0 ? ` (Skryto skupin pod prahem: ${hiddenCount}.)` : ""}
      </p>

      {rows.length === 0 ? (
        <p className="mt-4 text-[length:14px] text-[var(--text-muted)]">
          Žádná skupina zatím nedosáhla prahu {threshold} aktivních uživatelů v tomto období.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
          <table className="w-full min-w-[520px] border-collapse text-left text-[length:14px]">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[length:12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="px-4 py-2.5">{entityLabel}</th>
                <th className="px-4 py-2.5 text-right">Aktivní uživatelé</th>
                <th className="px-4 py-2.5 text-right">Zobrazení</th>
                <th className="px-4 py-2.5 text-right">Relace</th>
                <th className="px-4 py-2.5 text-right">Dokumenty</th>
                <th className="px-4 py-2.5 text-right">AI dotazy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.map((row) => (
                <tr key={row.code}>
                  <td className="px-4 py-2.5 font-medium text-[var(--text-primary)]">{row.name}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-[var(--text-primary)]">
                    {row.activeUsers}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-primary)]">
                    {row.views}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                    {row.sessions}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                    {row.docDownloads}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                    {row.chatQueries}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function AnalyticsDashboard({
  initialReport,
}: {
  initialReport: AnalyticsReport;
}) {
  const [report, setReport] = useState<AnalyticsReport>(initialReport);
  const [range, setRange] = useState<AnalyticsRange>(initialReport.range);
  const [device, setDevice] = useState<AnalyticsDeviceFilter>(initialReport.device);
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);

  async function loadReport(nextRange: AnalyticsRange, nextDevice: AnalyticsDeviceFilter) {
    setRange(nextRange);
    setDevice(nextDevice);
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/v1/admin/analytics?range=${encodeURIComponent(nextRange)}&device=${encodeURIComponent(nextDevice)}`,
        { cache: "no-store" },
      );
      const body = (await response.json()) as {
        data?: AnalyticsReport;
        error?: { message?: string; requestId?: string };
      };
      if (!response.ok || !body.data) {
        setError({
          message: body.error?.message ?? "Nepodařilo se načíst statistiky.",
          requestId: body.error?.requestId,
        });
        return;
      }
      setReport(body.data);
    } catch {
      setError({ message: "Spojení se serverem při načítání statistik selhalo." });
    } finally {
      setLoading(false);
    }
  }

  const exportHref = `/api/v1/admin/analytics/export?range=${encodeURIComponent(range)}&device=${encodeURIComponent(device)}`;
  const { summary, contentHealth, toolsAndTeams } = report;
  const maxTransitionCount = Math.max(1, ...report.transitions.map((t) => t.count));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Statistiky"
        description="Agregovaný přehled návštěvnosti, vyhledávání, toků čtenářů a zdraví obsahu intranetu."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Období statistik"
              className="inline-flex rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-0.5"
            >
              {RANGE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={range === option.value}
                  onClick={() => void loadReport(option.value, device)}
                  className={cn(
                    "rounded-[calc(var(--radius)-2px)] px-2.5 py-1.5 text-[length:13px] font-medium transition-colors",
                    range === option.value
                      ? "bg-[var(--brand-primary)] text-[var(--brand-primary-foreground)]"
                      : "text-[var(--text-primary)] hover:bg-[var(--surface)]",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Filtr typu zařízení"
              className="inline-flex rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-0.5"
            >
              {DEVICE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={device === option.value}
                  onClick={() => void loadReport(range, option.value)}
                  className={cn(
                    "rounded-[calc(var(--radius)-2px)] px-2.5 py-1.5 text-[length:13px] font-medium transition-colors",
                    device === option.value
                      ? "bg-[var(--brand-accent)] text-[var(--brand-accent-foreground)]"
                      : "text-[var(--text-primary)] hover:bg-[var(--surface)]",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <a
              href={exportHref}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Download className="size-4" aria-hidden />
              Export CSV
            </a>
          </div>
        }
      />

      {error ? (
        <ErrorState
          message={error.message}
          requestId={error.requestId}
          onRetry={() => void loadReport(range, device)}
        />
      ) : null}

      {/* Horní řada 6 KPI karet */}
      <section aria-label="Klíčové ukazatele" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label="Celková zobrazení"
          value={String(summary.totalPageViews)}
          sublabel={`Prům. ${summary.avgPagesPerSession} str. / relaci`}
          icon={Eye}
        />
        <KpiCard
          label="Unikátní uživatelé"
          value={String(summary.uniqueUsers)}
          sublabel={`DAU ${summary.dau} · WAU ${summary.wau} · MAU ${summary.mau}`}
          icon={Users}
        />
        <KpiCard
          label="Relace"
          value={String(summary.uniqueSessions)}
          sublabel={`Kliknutí: ${summary.totalClicks}`}
          icon={BarChart3}
        />
        <KpiCard
          label="Průměrná doba na stránce"
          value={formatDurationCs(summary.avgDurationSeconds)}
          sublabel="Aktivní čas v otevřené záložce"
          icon={Clock}
        />
        <KpiCard
          label="Stažení dokumentů"
          value={String(summary.totalDocDownloads)}
          sublabel={`Otevření v prohlížeči: ${summary.totalDocOpens}`}
          icon={FileDown}
        />
        <KpiCard
          label="Dotazy v AI chatu"
          value={String(summary.totalChatQueries)}
          sublabel={`Vyhledávání: ${summary.totalSearches}`}
          icon={Bot}
        />
      </section>

      {/* Záložky */}
      <div
        role="tablist"
        aria-label="Sekce statistik"
        className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3"
      >
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={cn(
              "rounded-[var(--radius)] border px-3.5 py-2 text-[length:14px] font-medium transition-colors",
              activeTab === tab.key
                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-[var(--brand-primary-foreground)]"
                : "border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? <LoadingState label="Aktualizuji statistiky…" /> : null}

      {/* Záložka 1: Přehled */}
      {activeTab === "overview" ? (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5 lg:col-span-2">
              <h2 className="mb-3 text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
                Vývoj návštěvnosti v čase
              </h2>
              <TimeSeriesChart points={report.timeSeries} />
            </section>

            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
              <h2 className="mb-3 text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
                Podíl zařízení
              </h2>
              <DeviceBreakdownChart items={report.deviceBreakdown} />
            </section>
          </div>

          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
                Top 5 nejnavštěvovanějších stránek
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab("pages")}
                className="text-[length:13px] font-medium text-[var(--brand-primary)] underline-offset-4 hover:underline"
              >
                Zobrazit všechny stránky
              </button>
            </div>
            <PagesTable rows={report.topPages.slice(0, 5)} />
          </section>
        </div>
      ) : null}

      {/* Záložka 2: Stránky a čtenost */}
      {activeTab === "pages" ? (
        <div className="flex flex-col gap-6">
          <section className="flex flex-col gap-3">
            <h2 className="text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
              Všechny navštívené stránky ({report.topPages.length})
            </h2>
            <PagesTable rows={report.topPages} />
          </section>

          <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
                  Mrtvý / nečtený obsah
                </h2>
                <p className="mt-1 text-[length:14px] leading-5 text-[var(--text-muted)]">
                  Publikovaný obsah bez jediné zaznamenané návštěvy nebo otevření ve zvoleném období.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">
                  Články: {contentHealth.unreadArticlesCount} / {contentHealth.totalPublishedArticles}
                </Badge>
                <Badge variant="outline">
                  Stránky: {contentHealth.unreadPagesCount} / {contentHealth.totalPublishedPages}
                </Badge>
                <Badge variant="outline">
                  Dokumenty: {contentHealth.unreadDocumentsCount} / {contentHealth.totalPublishedDocuments}
                </Badge>
              </div>
            </div>

            {contentHealth.unreadItems.length === 0 ? (
              <p className="mt-4 text-[length:14px] text-[var(--status-success)]">
                Skvělé — veškerý publikovaný obsah měl v tomto období alespoň jednu návštěvu.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
                <table className="w-full min-w-[480px] border-collapse text-left text-[length:14px]">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[length:12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="px-4 py-2">Typ</th>
                      <th className="px-4 py-2">Název</th>
                      <th className="px-4 py-2 text-right">Publikováno</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {contentHealth.unreadItems.map((item) => (
                      <tr key={`${item.type}-${item.href}`}>
                        <td className="px-4 py-2">
                          <Badge variant="secondary">{item.typeLabel}</Badge>
                        </td>
                        <td className="px-4 py-2">
                          <Link
                            href={item.href}
                            className="font-medium text-[var(--brand-primary)] underline-offset-4 hover:underline"
                          >
                            {item.title}
                          </Link>
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums text-[var(--text-muted)]">
                          {item.publishedAt ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* Záložka 3: Toky a klikání */}
      {activeTab === "flows" ? (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5 lg:col-span-2">
              <h2 className="text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
                Toky návštěvníků (Odkud → Kam)
              </h2>
              <p className="mt-1 text-[length:13px] text-[var(--text-muted)]">
                Nejčastější přechody mezi interními stránkami portálu (top 15).
              </p>

              {report.transitions.length === 0 ? (
                <p className="mt-4 text-[length:14px] text-[var(--text-muted)]">
                  Zatím nejsou zaznamenány žádné přechody mezi stránkami.
                </p>
              ) : (
                <ul className="mt-4 flex flex-col gap-3">
                  {report.transitions.map((tr) => (
                    <li
                      key={`${tr.fromPath}->${tr.toPath}`}
                      className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[length:14px]">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <span className="font-medium text-[var(--text-primary)]">{tr.fromTitle}</span>
                          <ArrowRight className="size-4 shrink-0 text-[var(--brand-accent)]" aria-hidden />
                          <span className="font-semibold text-[var(--brand-primary)]">{tr.toTitle}</span>
                        </div>
                        <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                          {tr.count}×
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                        <div
                          className="h-full rounded-full bg-[var(--brand-primary)]"
                          style={{ width: `${Math.max(4, (tr.count / maxTransitionCount) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
              <h2 className="text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
                Vstupní stránky
              </h2>
              <p className="mt-1 text-[length:13px] text-[var(--text-muted)]">
                První navštívená stránka v relaci.
              </p>

              {report.entryPages.length === 0 ? (
                <p className="mt-4 text-[length:14px] text-[var(--text-muted)]">
                  Zatím nejsou k dispozici vstupní stránky.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[var(--border)]">
                  {report.entryPages.map((entry) => (
                    <li key={entry.path} className="flex items-center justify-between gap-2 py-2.5 text-[length:14px]">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[var(--text-primary)]">{entry.title}</p>
                        <p className="truncate text-[length:12px] text-[var(--text-muted)]">{entry.path}</p>
                      </div>
                      <span className="shrink-0 tabular-nums text-[var(--text-muted)]">
                        <strong className="font-semibold text-[var(--text-primary)]">{entry.sessions}</strong>{" "}
                        ({entry.sharePct} %)
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
              <div className="flex items-center gap-2">
                <MousePointerClick className="size-4 text-[var(--brand-primary)]" aria-hidden />
                <h2 className="text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
                  Nejčastější kliknutí
                </h2>
              </div>
              {report.topClicks.length === 0 ? (
                <p className="mt-4 text-[length:14px] text-[var(--text-muted)]">
                  Zatím nebyla zaznamenána žádná sledovaná kliknutí.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[var(--border)]">
                  {report.topClicks.map((click) => (
                    <li
                      key={`${click.targetType}-${click.targetLabel}`}
                      className="flex items-center justify-between gap-2 py-2.5 text-[length:14px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Badge variant="outline" className="shrink-0 text-[length:11px]">
                          {click.targetTypeLabel}
                        </Badge>
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {click.targetLabel}
                        </span>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums text-[var(--text-primary)]">
                        {click.count}×
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
              <div className="flex items-center gap-2">
                <FileText className="size-4 text-[var(--brand-primary)]" aria-hidden />
                <h2 className="text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
                  Nejčastěji otevírané a stahované dokumenty
                </h2>
              </div>
              {report.topDocuments.length === 0 ? (
                <p className="mt-4 text-[length:14px] text-[var(--text-muted)]">
                  Zatím žádná otevření ani stažení dokumentů v tomto období.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[length:14px]">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-[length:12px] font-semibold uppercase text-[var(--text-muted)]">
                        <th className="py-2 pr-3">Dokument</th>
                        <th className="px-2 py-2 text-right">Otevření</th>
                        <th className="px-2 py-2 text-right">Stažení</th>
                        <th className="py-2 pl-2 text-right">Celkem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {report.topDocuments.map((doc) => (
                        <tr key={doc.path}>
                          <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{doc.title}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-[var(--text-muted)]">
                            {doc.opens}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums text-[var(--text-muted)]">
                            {doc.downloads}
                          </td>
                          <td className="py-2 pl-2 text-right font-semibold tabular-nums text-[var(--text-primary)]">
                            {doc.total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
              <div className="flex items-center gap-2">
                <Search className="size-4 text-[var(--brand-primary)]" aria-hidden />
                <h2 className="text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
                  Nejhledanější výrazy
                </h2>
              </div>
              {report.topSearches.length === 0 ? (
                <p className="mt-4 text-[length:14px] text-[var(--text-muted)]">
                  V tomto období zatím nebyly zadány žádné vyhledávací dotazy.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[var(--border)]">
                  {report.topSearches.map((item) => (
                    <li
                      key={item.query}
                      className="flex items-center justify-between gap-2 py-2 text-[length:14px]"
                    >
                      <span className="truncate font-medium text-[var(--text-primary)]">{item.query}</span>
                      <span className="shrink-0 tabular-nums text-[var(--text-muted)]">
                        <strong className="font-semibold text-[var(--text-primary)]">{item.count}×</strong>{" "}
                        (prům. {item.avgResults} výsl.)
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="size-4 text-[var(--status-warning)]" aria-hidden />
                <h2 className="text-[length:18px] font-semibold leading-6 text-[var(--text-primary)]">
                  Dotazy bez výsledku (0 nálezů)
                </h2>
              </div>
              <p className="mt-1 text-[length:13px] text-[var(--text-muted)]">
                Ukazuje, jaká témata nebo dokumenty zaměstnanci hledají, ale na intranetu chybí.
              </p>
              {report.zeroResultSearches.length === 0 ? (
                <p className="mt-4 text-[length:14px] text-[var(--text-muted)]">
                  Žádné vyhledávání neskončilo s nulovým výsledkem.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[var(--border)]">
                  {report.zeroResultSearches.map((item) => (
                    <li
                      key={item.query}
                      className="flex items-center justify-between gap-2 py-2 text-[length:14px]"
                    >
                      <span className="truncate font-medium text-[var(--text-primary)]">{item.query}</span>
                      <span className="inline-flex shrink-0 items-center rounded-full bg-[var(--status-warning-bg)] px-2 py-0.5 text-[length:12px] font-semibold tabular-nums text-[var(--status-warning)]">
                        {item.count}× bez nálezu
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      ) : null}

      {/* Záložka 4: Nástroje a týmy */}
      {activeTab === "tools" ? (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
              <div className="flex items-center gap-2">
                <Bot className="size-4 text-[var(--brand-primary)]" aria-hidden />
                <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">
                  AI Chatbot
                </h2>
              </div>
              <dl className="mt-3 flex flex-col gap-1.5 text-[length:14px]">
                <div className="flex justify-between">
                  <dt className="text-[var(--text-muted)]">Celkem dotazů</dt>
                  <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                    {toolsAndTeams.chatbot.totalQueries}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-muted)]">Unikátní uživatelé</dt>
                  <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                    {toolsAndTeams.chatbot.uniqueUsers}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-muted)]">Úspěšné odpovědi</dt>
                  <dd className="tabular-nums text-[var(--status-success)]">
                    {toolsAndTeams.chatbot.okCount}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-muted)]">Kliknutí na citace</dt>
                  <dd className="tabular-nums text-[var(--text-primary)]">
                    {toolsAndTeams.chatbot.citationClicks}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-muted)]">Blokováno PII / limit / chyba</dt>
                  <dd className="tabular-nums text-[var(--text-muted)]">
                    {toolsAndTeams.chatbot.piiBlockedCount} / {toolsAndTeams.chatbot.rateLimitedCount} /{" "}
                    {toolsAndTeams.chatbot.errorCount}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
              <div className="flex items-center gap-2">
                <Vote className="size-4 text-[var(--brand-primary)]" aria-hidden />
                <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">
                  Ankety
                </h2>
              </div>
              <dl className="mt-3 flex flex-col gap-1.5 text-[length:14px]">
                <div className="flex justify-between">
                  <dt className="text-[var(--text-muted)]">Publikované ankety</dt>
                  <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                    {toolsAndTeams.polls.publishedPollsCount}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-muted)]">Hlasů ve zvoleném období</dt>
                  <dd className="font-semibold tabular-nums text-[var(--text-primary)]">
                    {toolsAndTeams.polls.votesInPeriod}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-muted)]">Unikátní hlasující</dt>
                  <dd className="tabular-nums text-[var(--text-primary)]">
                    {toolsAndTeams.polls.uniqueVotersInPeriod}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-[var(--brand-primary)]" aria-hidden />
                <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">
                  Povinné čtení
                </h2>
              </div>
              <p className="mt-3 text-[length:28px] font-semibold tabular-nums text-[var(--text-primary)]">
                {toolsAndTeams.mandatoryReads.avgConfirmationRatePct} %
              </p>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div
                  className="h-full rounded-full bg-[var(--status-success)]"
                  style={{ width: `${Math.min(100, toolsAndTeams.mandatoryReads.avgConfirmationRatePct)}%` }}
                />
              </div>
              <p className="mt-2 text-[length:13px] text-[var(--text-muted)]">
                Průměrná míra potvrzení u {toolsAndTeams.mandatoryReads.mandatoryArticlesCount}{" "}
                povinných článků ({toolsAndTeams.mandatoryReads.confirmedTotal} z{" "}
                {toolsAndTeams.mandatoryReads.expectedTotal} očekávaných potvrzení).
              </p>
            </section>
          </div>

          <GroupActivitySection
            title="Agregovaná aktivita podle divize"
            entityLabel="Divize"
            rows={toolsAndTeams.divisions}
            hiddenCount={toolsAndTeams.hiddenDivisionsCount}
            threshold={toolsAndTeams.privacyThreshold}
          />

          <GroupActivitySection
            title="Agregovaná aktivita podle lokace"
            entityLabel="Lokace"
            rows={toolsAndTeams.locations}
            hiddenCount={toolsAndTeams.hiddenLocationsCount}
            threshold={toolsAndTeams.privacyThreshold}
          />
        </div>
      ) : null}

      {/* Zápatí s poznámkou o soukromí */}
      <footer className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3 text-[length:13px] leading-5 text-[var(--text-muted)]">
        <p className="font-medium text-[var(--text-primary)]">
          Statistiky jsou výhradně agregované pro zlepšování intranetu — neevidují pohyb ani obsah
          zpráv konkrétních zaměstnanců.
        </p>
        <p className="mt-1">
          Aktualizováno: {report.generatedAt} (Europe/Prague) · Doporučená retence událostí:{" "}
          {report.retentionDays} dní.
        </p>
      </footer>
    </div>
  );
}
