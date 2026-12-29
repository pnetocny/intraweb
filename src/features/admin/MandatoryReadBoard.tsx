"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { formatPragueDate } from "@/lib/prague-time";
import type { MandatoryReadDetail, MandatoryReadRecipient, MandatoryReadSummary } from "@/features/admin/read-receipt-report";

type ListFilter = "vse" | "nedokoncene";
type ListSort = "datum-desc" | "datum-asc" | "procento-asc" | "procento-desc";
type RecipientFilter = "vsichni" | "potvrzeno" | "nepotvrzeno";

type ApiErrorBody = {
  error?: { message?: string; requestId?: string };
};

function matchesText(value: string, query: string): boolean {
  if (!query) {
    return true;
  }
  return value.toLocaleLowerCase("cs").includes(query.toLocaleLowerCase("cs"));
}

function ProgressBar({ percent }: { percent: number }) {
  const width = Math.max(0, Math.min(100, percent));
  return (
    <div
      className="h-2 overflow-hidden rounded-[var(--radius)] bg-[var(--surface-muted)]"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={width}
      aria-label={`Potvrzeno ${width} %`}
    >
      <div className="h-full bg-[var(--status-success)]" style={{ width: `${width}%` }} />
    </div>
  );
}

export function MandatoryReadBoard({ articles }: { articles: MandatoryReadSummary[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ListFilter>("vse");
  const [sort, setSort] = useState<ListSort>("datum-desc");
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MandatoryReadDetail | null>(null);
  const [detailError, setDetailError] = useState<{ message: string; requestId?: string } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [recipientFilter, setRecipientFilter] = useState<RecipientFilter>("vsichni");
  const [recipientQuery, setRecipientQuery] = useState("");
  const [division, setDivision] = useState("");
  const [location, setLocation] = useState("");

  const visible = useMemo(() => {
    const filtered = articles.filter((article) => {
      if (!matchesText(article.title, query.trim())) {
        return false;
      }
      if (filter === "nedokoncene" && article.percent >= 100) {
        return false;
      }
      return true;
    });
    return [...filtered].sort((left, right) => {
      if (sort === "datum-asc") {
        return (left.publishedAt ?? "").localeCompare(right.publishedAt ?? "");
      }
      if (sort === "procento-asc") {
        return left.percent - right.percent || left.title.localeCompare(right.title, "cs");
      }
      if (sort === "procento-desc") {
        return right.percent - left.percent || left.title.localeCompare(right.title, "cs");
      }
      return (right.publishedAt ?? "").localeCompare(left.publishedAt ?? "");
    });
  }, [articles, filter, query, sort]);

  async function openArticle(articleId: string, force = false) {
    if (!force && openId === articleId) {
      setOpenId(null);
      setDetail(null);
      setDetailError(null);
      return;
    }
    setOpenId(articleId);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    setRecipientFilter("vsichni");
    setRecipientQuery("");
    setDivision("");
    setLocation("");
    try {
      const response = await fetch(`/api/v1/mandatory-reads/${articleId}`);
      const body = (await response.json()) as { data?: MandatoryReadDetail } & ApiErrorBody;
      if (!response.ok || !body.data) {
        setDetailError({
          message: body.error?.message ?? "Přehled příjemců se nepodařilo načíst.",
          requestId: body.error?.requestId,
        });
        return;
      }
      setDetail(body.data);
    } catch {
      setDetailError({ message: "Přehled příjemců se nepodařilo načíst." });
    } finally {
      setDetailLoading(false);
    }
  }

  const recipients = useMemo(() => {
    if (!detail) {
      return [] as MandatoryReadRecipient[];
    }
    return detail.recipients.filter((recipient) => {
      if (recipientFilter === "potvrzeno" && !recipient.confirmed) {
        return false;
      }
      if (recipientFilter === "nepotvrzeno" && recipient.confirmed) {
        return false;
      }
      if (division && recipient.divisionCode !== division) {
        return false;
      }
      if (location && recipient.locationCode !== location) {
        return false;
      }
      const haystack = `${recipient.name} ${recipient.email}`;
      return matchesText(haystack, recipientQuery.trim());
    });
  }, [detail, division, location, recipientFilter, recipientQuery]);

  if (articles.length === 0) {
    return (
      <EmptyState
        title="Žádný publikovaný povinný článek"
        description="Až bude publikovaná povinná zpráva, uvidíte tady souhrn potvrzení."
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-3 md:flex-row md:flex-wrap md:items-end">
        <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-[length:12px] text-[var(--text-muted)]">
          Hledat podle názvu
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Název povinné zprávy"
          />
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtr dokončení">
          <Button type="button" size="sm" variant={filter === "vse" ? "default" : "outline"} onClick={() => setFilter("vse")}>
            Vše
          </Button>
          <Button
            type="button"
            size="sm"
            variant={filter === "nedokoncene" ? "default" : "outline"}
            onClick={() => setFilter("nedokoncene")}
          >
            Jen nedokončené
          </Button>
        </div>
        <label className="flex flex-col gap-1 text-[length:12px] text-[var(--text-muted)]">
          Řazení
          <select
            className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
            value={sort}
            onChange={(event) => setSort(event.target.value as ListSort)}
          >
            <option value="datum-desc">Nejnovější</option>
            <option value="datum-asc">Nejstarší</option>
            <option value="procento-asc">Nejnižší % potvrzení</option>
            <option value="procento-desc">Nejvyšší % potvrzení</option>
          </select>
        </label>
      </div>

      {visible.length === 0 ? (
        <EmptyState title="Žádná povinná zpráva neodpovídá filtru" description="Upravte hledání, filtr nebo řazení." />
      ) : (
        visible.map((article) => {
          const expanded = openId === article.id;
          return (
            <article
              key={article.id}
              className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
            >
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <h2 className="text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">
                    {article.title}
                  </h2>
                  <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">
                    v{article.version}
                    {article.publishedAt ? ` · ${formatPragueDate(new Date(article.publishedAt))}` : ""}
                    {` · ${article.audienceSummary}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => void openArticle(article.id)}>
                    {expanded ? "Skrýt přehled příjemců" : "Zobrazit přehled příjemců"}
                  </Button>
                  <Button
                    variant="outline"
                    nativeButton={false}
                    render={<a href={`/api/v1/mandatory-reads/${article.id}/export`} />}
                  >
                    Export CSV
                  </Button>
                </div>
              </div>
              <div className="mt-4">
                <p className="text-[length:16px] font-semibold text-[var(--text-primary)]">
                  {article.confirmedCount} / {article.totalRecipients} potvrzeno ({article.percent} %)
                </p>
                <div className="mt-2">
                  <ProgressBar percent={article.percent} />
                </div>
                <p className="mt-2 text-[length:14px] text-[var(--text-muted)]">
                  Potvrzeno: {article.confirmedCount} · Čeká: {article.pendingCount}
                </p>
              </div>

              {expanded ? (
                <div className="mt-4 border-t border-[var(--border)] pt-4">
                  {detailLoading ? <LoadingState label="Načítám příjemce…" /> : null}
                  {detailError ? (
                    <ErrorState
                      message={detailError.message}
                      requestId={detailError.requestId}
                      onRetry={() => void openArticle(article.id, true)}
                    />
                  ) : null}
                  {detail && detail.id === article.id ? (
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtr potvrzení">
                        <Button
                          type="button"
                          size="sm"
                          variant={recipientFilter === "vsichni" ? "default" : "outline"}
                          onClick={() => setRecipientFilter("vsichni")}
                        >
                          Všichni ({detail.totalRecipients})
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={recipientFilter === "potvrzeno" ? "default" : "outline"}
                          onClick={() => setRecipientFilter("potvrzeno")}
                        >
                          Potvrzeno ({detail.confirmedCount})
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={recipientFilter === "nepotvrzeno" ? "default" : "outline"}
                          onClick={() => setRecipientFilter("nepotvrzeno")}
                        >
                          Nepotvrzeno ({detail.pendingCount})
                        </Button>
                      </div>
                      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
                        <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-[length:12px] text-[var(--text-muted)]">
                          Hledat jméno nebo e-mail
                          <Input
                            value={recipientQuery}
                            onChange={(event) => setRecipientQuery(event.target.value)}
                            placeholder="Jméno nebo e-mail"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[length:12px] text-[var(--text-muted)]">
                          Divize
                          <select
                            className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
                            value={division}
                            onChange={(event) => setDivision(event.target.value)}
                          >
                            <option value="">Vše</option>
                            {detail.divisions.map((item) => (
                              <option key={item.code} value={item.code}>
                                {item.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-[length:12px] text-[var(--text-muted)]">
                          Lokace
                          <select
                            className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
                            value={location}
                            onChange={(event) => setLocation(event.target.value)}
                          >
                            <option value="">Vše</option>
                            {detail.locations.map((item) => (
                              <option key={item.code} value={item.code}>
                                {item.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      {recipients.length === 0 ? (
                        <EmptyState title="Žádný příjemce neodpovídá filtru" description="Upravte hledání nebo filtry příjemců." />
                      ) : (
                        <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
                          <table className="w-full min-w-[720px] text-left text-[length:14px]">
                            <thead className="bg-[var(--surface-muted)]">
                              <tr>
                                <th className="px-3 py-2">Jméno</th>
                                <th className="px-3 py-2">E-mail</th>
                                <th className="px-3 py-2">Divize</th>
                                <th className="px-3 py-2">Pobočka</th>
                                <th className="px-3 py-2">Stav</th>
                                <th className="px-3 py-2">Datum a čas potvrzení</th>
                              </tr>
                            </thead>
                            <tbody>
                              {recipients.map((recipient) => (
                                <tr key={recipient.id} className="border-t border-[var(--border)]">
                                  <td className="px-3 py-2 text-[var(--text-primary)]">{recipient.name}</td>
                                  <td className="px-3 py-2 text-[var(--text-primary)]">{recipient.email}</td>
                                  <td className="px-3 py-2 text-[var(--text-primary)]">{recipient.division}</td>
                                  <td className="px-3 py-2 text-[var(--text-primary)]">{recipient.location}</td>
                                  <td className="px-3 py-2">
                                    <span
                                      className={
                                        recipient.confirmed
                                          ? "rounded-full bg-[var(--status-success-bg)] px-2 py-0.5 text-[length:12px] font-medium text-[var(--status-success)]"
                                          : "rounded-full bg-[var(--status-warning-bg)] px-2 py-0.5 text-[length:12px] font-medium text-[var(--status-warning)]"
                                      }
                                    >
                                      {recipient.confirmed ? "Potvrzeno" : "Nepotvrzeno"}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 text-[var(--text-primary)]">{recipient.confirmedAt ?? "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </article>
          );
        })
      )}
    </div>
  );
}
