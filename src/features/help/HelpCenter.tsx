"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, ChevronDown, CircleHelp, Search, Shield, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  roleDisplayLabel,
  roleHelpDescription,
  type HelpFaqItem,
  type HelpRoleScope,
  type HelpSection,
} from "@/features/help/help-content";
import type { Role } from "@/lib/permissions";

export type EditorPermissionSummary = {
  moduleLabel: string;
  actions: string[];
};

function ScopeIcon({ scope }: { scope: HelpRoleScope }) {
  if (scope === "ADMIN") {
    return <Shield className="size-4 text-[var(--brand-primary)]" aria-hidden />;
  }
  if (scope === "EDITOR") {
    return <BookOpen className="size-4 text-[var(--brand-accent)]" aria-hidden />;
  }
  return <Sparkles className="size-4 text-[var(--brand-primary)]" aria-hidden />;
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("cs-CZ")
    .trim();
}

export function HelpCenter({
  role,
  sections,
  faq,
  editorSummaries = [],
}: {
  role: Role;
  sections: HelpSection[];
  faq: HelpFaqItem[];
  editorSummaries?: EditorPermissionSummary[];
}) {
  const [query, setQuery] = useState("");
  const [openFaqIds, setOpenFaqIds] = useState<string[]>(() => (faq[0] ? [faq[0].id] : []));

  const normalized = normalizeSearch(query);

  const filteredSections = useMemo(() => {
    if (!normalized) {
      return sections;
    }
    return sections
      .map((section) => ({
        ...section,
        cards: section.cards.filter((card) => {
          const haystack = normalizeSearch(`${section.title} ${card.title} ${card.summary} ${card.points.join(" ")}`);
          return haystack.includes(normalized);
        }),
      }))
      .filter((section) => section.cards.length > 0);
  }, [normalized, sections]);

  const filteredFaq = useMemo(() => {
    if (!normalized) {
      return faq;
    }
    return faq.filter((item) => normalizeSearch(`${item.question} ${item.answer}`).includes(normalized));
  }, [faq, normalized]);

  function toggleFaq(id: string) {
    setOpenFaqIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4 shadow-xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="border-[var(--brand-primary)] text-[var(--brand-primary)]">
                Role: {roleDisplayLabel(role)}
              </Badge>
              {sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[length:12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-muted)]"
                >
                  {section.title}
                </a>
              ))}
            </div>
            <p className="text-[length:14px] text-[var(--text-muted)]">{roleHelpDescription(role)}</p>
          </div>
          <div className="relative w-full md:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Hledat v nápovědě…"
              aria-label="Hledat v nápovědě"
              className="bg-[var(--surface)] pl-8"
            />
          </div>
        </div>

        {role === "EDITOR" && editorSummaries.length > 0 ? (
          <div className="mt-4 border-t border-[var(--border)] pt-3">
            <p className="mb-2 text-[length:13px] font-semibold text-[var(--text-primary)]">
              Vaše přidělená editorská oprávnění
            </p>
            <div className="flex flex-wrap gap-2">
              {editorSummaries.map((item) => (
                <span
                  key={item.moduleLabel}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[length:12px] text-[var(--text-primary)]"
                >
                  <strong>{item.moduleLabel}:</strong>
                  <span className="text-[var(--text-muted)]">{item.actions.join(", ")}</span>
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {filteredSections.length === 0 && filteredFaq.length === 0 ? (
        <EmptyState
          icon={CircleHelp}
          title="V nápovědě se nic nenašlo"
          description="Zkuste upravit hledaný výraz nebo vymazat filtr."
        />
      ) : null}

      {filteredSections.map((section) => (
        <section key={section.id} id={section.id} className="scroll-mt-20 flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <ScopeIcon scope={section.scope} />
              <h2 className="text-[length:20px] font-semibold leading-7 text-[var(--text-primary)]">{section.title}</h2>
              <Badge variant="secondary" className="text-[length:11px]">
                {section.badge}
              </Badge>
            </div>
            <p className="text-[length:14px] text-[var(--text-muted)]">{section.description}</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {section.cards.map((card) => (
              <article
                key={card.id}
                className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4 shadow-xs"
              >
                <div>
                  <h3 className="text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">{card.title}</h3>
                  <p className="mt-0.5 text-[length:13px] text-[var(--text-muted)]">{card.summary}</p>
                </div>
                <ul className="flex flex-col gap-1.5 pl-4 text-[length:14px] leading-5 text-[var(--text-primary)] list-disc">
                  {card.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
                {card.href && card.hrefLabel ? (
                  <div className="mt-auto pt-1">
                    <Link
                      href={card.href}
                      className="inline-flex items-center gap-1.5 text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
                    >
                      {card.hrefLabel}
                      <ArrowRight className="size-3.5" aria-hidden />
                    </Link>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      ))}

      {filteredFaq.length > 0 ? (
        <section id="caste-dotazy" className="scroll-mt-20 flex flex-col gap-3">
          <h2 className="text-[length:20px] font-semibold leading-7 text-[var(--text-primary)]">Časté dotazy</h2>
          <div className="flex flex-col gap-2">
            {filteredFaq.map((item) => {
              const open = openFaqIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] shadow-xs"
                >
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggleFaq(item.id)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[length:15px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-[var(--radius)]"
                  >
                    <span>{item.question}</span>
                    <ChevronDown
                      className={`size-4 shrink-0 text-[var(--text-muted)] transition-transform ${open ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>
                  {open ? (
                    <div className="border-t border-[var(--border)] px-4 py-3 text-[length:14px] leading-6 text-[var(--text-muted)]">
                      {item.answer}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
