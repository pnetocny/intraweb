"use client";

import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { requestOpenMandatoryArticle } from "@/lib/mandatory-open";

export type MandatoryReadItem = {
  id: string;
  slug: string;
  title: string;
  perex: string;
};

export function MandatoryReadsEmptyStrip() {
  return (
    <p className="flex items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[length:14px] leading-5 text-[var(--text-muted)]">
      <ClipboardList className="size-4 shrink-0" aria-hidden />
      <span>Nemáte žádné nepřečtené povinné zprávy.</span>
      <Link href="/aktuality?povinne=1" className="ml-auto shrink-0 font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline">
        Přehled
      </Link>
    </p>
  );
}

function pendingLabel(count: number): string {
  if (count === 1) {
    return "Máte 1 nepřečtenou povinnou zprávu.";
  }
  if (count >= 2 && count <= 4) {
    return `Máte ${count} nepřečtené povinné zprávy.`;
  }
  return `Máte ${count} nepřečtených povinných zpráv.`;
}

export function MandatoryReadsWidget({ articles }: { articles: MandatoryReadItem[] }) {
  const first = articles[0];
  if (!first) {
    return null;
  }

  return (
    <div className="rounded-[var(--radius)] border border-[var(--status-warning)] bg-[var(--status-warning-bg)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">Povinné k přečtení</h2>
          <p className="mt-1 text-[length:14px] leading-5 text-[var(--text-muted)]">{pendingLabel(articles.length)}</p>
        </div>
        <Button type="button" onClick={() => requestOpenMandatoryArticle(first.id)}>
          Přečíst a potvrdit
        </Button>
      </div>
      <ul className="mt-3 flex flex-col gap-2">
        {articles.map((article) => (
          <li key={article.id}>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] bg-[var(--surface)] px-3 py-2">
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => requestOpenMandatoryArticle(article.id)}
              >
                <span className="block text-[length:14px] font-semibold leading-5 text-[var(--text-primary)]">{article.title}</span>
                {article.perex ? (
                  <span className="mt-1 block text-[length:12px] leading-4 text-[var(--text-muted)]">{article.perex}</span>
                ) : null}
              </button>
              <Button type="button" size="sm" onClick={() => requestOpenMandatoryArticle(article.id)}>
                Přečíst a potvrdit
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3">
        <Link href="/aktuality?povinne=1" className={buttonVariants({ variant: "link" })}>
          Přehled povinných zpráv
        </Link>
      </p>
    </div>
  );
}
