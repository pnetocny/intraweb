"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BlockNoteRenderer } from "@/features/editor/BlockNoteRenderer";
import { PROSE_BG_COLOR_OPTIONS, PROSE_TEXT_COLOR_OPTIONS } from "@/lib/prose-tokens";
import type { BlockNoteBlock } from "@/lib/blocknote-content";

const SPECIMEN_BLOCKS: BlockNoteBlock[] = [
  {
    id: "spec-h1",
    type: "heading",
    props: { level: 1, textAlignment: "left" },
    content: [{ type: "text", text: "Nadpis H1 — Hlavní sekce článku (28/36)", styles: {} }],
  },
  {
    id: "spec-p1",
    type: "paragraph",
    props: { textAlignment: "left" },
    content: [
      { type: "text", text: "Běžný odstavec používá písmo ", styles: {} },
      { type: "text", text: "Source Sans 3", styles: { bold: true } },
      { type: "text", text: " s plnou českou diakritikou (", styles: {} },
      { type: "text", text: "Příliš žluťoučký kůň úpěl ďábelské ódy", styles: { italic: true } },
      { type: "text", text: "), podporuje ", styles: {} },
      { type: "text", text: "podtržení", styles: { underline: true } },
      { type: "text", text: ", ", styles: {} },
      { type: "text", text: "přeškrtnutí", styles: { strike: true } },
      { type: "text", text: ", inline kód ", styles: {} },
      { type: "text", text: "POST /api/v1/media", styles: { code: true } },
      { type: "text", text: ", horní index m", styles: {} },
      { type: "text", text: "2", styles: { superscript: true } },
      { type: "text", text: ", dolní index H", styles: {} },
      { type: "text", text: "2", styles: { subscript: true } },
      { type: "text", text: "O i ", styles: {} },
      {
        type: "link",
        href: "/dokumenty",
        openInNewTab: false,
        content: [{ type: "text", text: "interní odkaz na dokumenty", styles: { linkTarget: "same" } }],
      },
      { type: "text", text: ".", styles: {} },
    ],
  },
  {
    id: "spec-h2",
    type: "heading",
    props: { level: 2, textAlignment: "left" },
    content: [{ type: "text", text: "Nadpis H2 — Podsekce (22/30)", styles: {} }],
  },
  {
    id: "spec-p-colors",
    type: "paragraph",
    props: { textAlignment: "left" },
    content: [
      { type: "text", text: "Sémantické barvy obsahu: ", styles: {} },
      { type: "text", text: "primární text", styles: { textColor: "primary", bold: true } },
      { type: "text", text: ", ", styles: {} },
      { type: "text", text: "akcentní text", styles: { textColor: "accent", bold: true } },
      { type: "text", text: ", ", styles: {} },
      { type: "text", text: "zvýraznění info", styles: { backgroundColor: "info", textColor: "info" } },
      { type: "text", text: ", ", styles: {} },
      { type: "text", text: "úspěch", styles: { backgroundColor: "success", textColor: "success" } },
      { type: "text", text: ", ", styles: {} },
      { type: "text", text: "varování", styles: { backgroundColor: "warning", textColor: "warning" } },
      { type: "text", text: " a ", styles: {} },
      { type: "text", text: "upozornění na chybu", styles: { backgroundColor: "danger", textColor: "danger" } },
      { type: "text", text: ".", styles: {} },
    ],
  },
  {
    id: "spec-h3",
    type: "heading",
    props: { level: 3, textAlignment: "left" },
    content: [{ type: "text", text: "Nadpis H3 — Třetí úroveň (18/26)", styles: {} }],
  },
  {
    id: "spec-h4",
    type: "heading",
    props: { level: 4, textAlignment: "left" },
    content: [{ type: "text", text: "Nadpis H4 — Detailní podnadpis (16/24)", styles: {} }],
  },
  {
    id: "spec-ul-1",
    type: "bulletListItem",
    content: [{ type: "text", text: "Odrážkový seznam drží jednotné řádkování 17/28 px.", styles: {} }],
  },
  {
    id: "spec-ul-2",
    type: "bulletListItem",
    content: [{ type: "text", text: "Konzistentní vzhled mezi editorem, čtenářem i povinným modalem.", styles: {} }],
  },
  {
    id: "spec-ol-1",
    type: "numberedListItem",
    content: [{ type: "text", text: "První krok postupu v číslovaném seznamu.", styles: {} }],
  },
  {
    id: "spec-ol-2",
    type: "numberedListItem",
    content: [{ type: "text", text: "Druhý krok postupu v číslovaném seznamu.", styles: {} }],
  },
  {
    id: "spec-quote",
    type: "quote",
    content: [
      {
        type: "text",
        text: "Citace zvýrazňuje klíčové sdělení levým okrajem v primární barvě a jemným podkladem.",
        styles: {},
      },
    ],
  },
  {
    id: "spec-callout-info",
    type: "callout",
    props: { variant: "info", borderColor: "default" },
    content: [{ type: "text", text: "Informační box pro doplňující kontext a interní pokyny.", styles: {} }],
  },
  {
    id: "spec-callout-tip",
    type: "callout",
    props: { variant: "tip", borderColor: "default" },
    content: [{ type: "text", text: "Praktický tip pro kolegy nebo doporučený postup.", styles: {} }],
  },
  {
    id: "spec-callout-warning",
    type: "callout",
    props: { variant: "warning", borderColor: "default" },
    content: [{ type: "text", text: "Upozornění na termín, odstávku nebo změnu pravidel.", styles: {} }],
  },
  {
    id: "spec-callout-important",
    type: "callout",
    props: { variant: "important", borderColor: "primary" },
    content: [{ type: "text", text: "Důležité firemní sdělení s rámečkem v primární barvě.", styles: {} }],
  },
  {
    id: "spec-divider",
    type: "divider",
  },
  {
    id: "spec-table",
    type: "table",
    content: {
      type: "tableContent",
      headerRows: 1,
      rows: [
        {
          cells: [
            [{ type: "text", text: "Kategorie", styles: { bold: true } }],
            [{ type: "text", text: "Určení", styles: { bold: true } }],
            [{ type: "text", text: "Stav", styles: { bold: true } }],
          ],
        },
        {
          cells: [
            [{ type: "text", text: "Aktuality", styles: {} }],
            [{ type: "text", text: "Všichni zaměstnanci", styles: {} }],
            [{ type: "text", text: "Publikováno", styles: { textColor: "success" } }],
          ],
        },
        {
          cells: [
            [{ type: "text", text: "BOZP", styles: {} }],
            [{ type: "text", text: "Povinné potvrzení", styles: {} }],
            [{ type: "text", text: "Vyžaduje podpis", styles: { textColor: "warning" } }],
          ],
        },
      ],
    },
  },
];

const CORE_SWATCHES = [
  { name: "Primární", cssVar: "--brand-primary", fgVar: "--brand-primary-foreground" },
  { name: "Sekundární", cssVar: "--brand-secondary", fgVar: "--brand-secondary-foreground" },
  { name: "Akcent", cssVar: "--brand-accent", fgVar: "--brand-accent-foreground" },
  { name: "Povrch", cssVar: "--surface", fgVar: "--text-primary" },
  { name: "Tlumený povrch", cssVar: "--surface-muted", fgVar: "--text-primary" },
  { name: "Hlavní text", cssVar: "--text-primary", fgVar: "--surface" },
  { name: "Tlumený text", cssVar: "--text-muted", fgVar: "--surface" },
  { name: "Okraj", cssVar: "--border", fgVar: "--text-primary" },
] as const;

export function TypographySpecimen() {
  return (
    <section
      aria-labelledby="specimen-heading"
      className="mt-8 flex flex-col gap-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5"
    >
      <div>
        <h2 id="specimen-heading" className="text-[length:22px] font-[650] leading-[30px] text-[var(--text-primary)]">
          Vzorník typografie a bloků
        </h2>
        <p className="mt-1 text-[length:14px] leading-5 text-[var(--text-muted)]">
          Živá ukázka centrální knihovny <code>.intraweb-prose</code>, palety a ovládacích prvků s právě upravovanými brand tokeny.
        </p>
      </div>

      {/* Paleta základních tokenů */}
      <div className="flex flex-col gap-2">
        <h3 className="text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">
          Základní a sémantická paleta
        </h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CORE_SWATCHES.map((swatch) => (
            <div
              key={swatch.cssVar}
              className="rounded-[var(--radius)] border border-[var(--border)] p-3"
              style={{
                backgroundColor: `var(${swatch.cssVar})`,
                color: `var(${swatch.fgVar})`,
              }}
            >
              <p className="text-[length:13px] font-semibold leading-4">{swatch.name}</p>
              <p className="mt-1 text-[length:11px] opacity-90">{swatch.cssVar}</p>
            </div>
          ))}
        </div>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
            <p className="mb-2 text-[length:12px] font-semibold text-[var(--text-muted)]">Povolené barvy textu v obsahu</p>
            <div className="flex flex-wrap gap-2">
              {PROSE_TEXT_COLOR_OPTIONS.map((option) => (
                <span
                  key={option.value}
                  className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[length:12px] font-medium"
                  style={{ color: option.token }}
                >
                  {option.label}
                </span>
              ))}
            </div>
          </div>
          <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
            <p className="mb-2 text-[length:12px] font-semibold text-[var(--text-muted)]">Povolená podbarvení v obsahu</p>
            <div className="flex flex-wrap gap-2">
              {PROSE_BG_COLOR_OPTIONS.map((option) => (
                <span
                  key={option.value}
                  className="rounded border border-[var(--border)] px-2 py-0.5 text-[length:12px] font-medium text-[var(--text-primary)]"
                  style={{ backgroundColor: option.token }}
                >
                  {option.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Tlačítka a štítky */}
      <div className="flex flex-col gap-2">
        <h3 className="text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">
          Tlačítka a štítky
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button">Primární akce</Button>
          <Button type="button" variant="secondary">
            Sekundární
          </Button>
          <Button type="button" variant="outline">
            Obrysové
          </Button>
          <Button type="button" variant="ghost">
            Jemné
          </Button>
          <Button type="button" variant="destructive">
            Smazat
          </Button>
          <Badge>Povinné čtení</Badge>
          <Badge variant="secondary">Novinky</Badge>
          <Badge variant="outline">Zlín</Badge>
        </div>
      </div>

      {/* Živá ukázka článkové typografie */}
      <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
        <p className="mb-3 text-[length:12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Ukázka obsahu článku (.intraweb-prose)
        </p>
        <p className="intraweb-perex">
          Zvýrazněný úvod (perex) krátce shrnuje podstatu aktuality a vizuálně ji odděluje akcentní svislou linkou.
        </p>
        <BlockNoteRenderer body={SPECIMEN_BLOCKS} />
      </div>
    </section>
  );
}
