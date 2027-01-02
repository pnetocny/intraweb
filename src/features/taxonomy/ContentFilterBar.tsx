"use client";

import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  buildSearchQuery,
  UNCATEGORIZED_CATEGORY_LABEL,
  UNCATEGORIZED_CATEGORY_VALUE,
} from "@/lib/content-query";

export type FilterOption = {
  value: string;
  label: string;
};

export function ContentFilterBar({
  searchPlaceholder,
  categories,
  tags,
  extraSelects,
  showViewToggle = false,
  showMandatoryToggle = false,
  mandatoryLabel = "Povinné",
  showPollsToggle = false,
  pollsLabel = "Jen ankety",
}: {
  searchPlaceholder?: string;
  categories?: FilterOption[];
  tags: FilterOption[];
  extraSelects?: Array<{ name: string; label: string; options: FilterOption[]; emptyLabel?: string }>;
  showViewToggle?: boolean;
  showMandatoryToggle?: boolean;
  mandatoryLabel?: string;
  showPollsToggle?: boolean;
  pollsLabel?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedTags = searchParams.getAll("tag");
  const query = searchParams.get("q") ?? "";
  const view = searchParams.get("zobrazeni") === "seznam" ? "seznam" : "karty";

  function currentParams(overrides: Record<string, string | string[] | undefined> = {}) {
    const next: Record<string, string | string[] | undefined> = {
      q: searchParams.get("q") ?? undefined,
      kategorie: searchParams.get("kategorie") ?? undefined,
      typ: searchParams.get("typ") ?? undefined,
      divize: searchParams.get("divize") ?? undefined,
      lokace: searchParams.get("lokace") ?? undefined,
      role: searchParams.get("role") ?? undefined,
      tym: searchParams.get("tym") ?? undefined,
      nadrizeny: searchParams.get("nadrizeny") ?? undefined,
      zobrazeni: searchParams.get("zobrazeni") ?? undefined,
      povinne: searchParams.get("povinne") ?? undefined,
      ankety: searchParams.get("ankety") ?? undefined,
      stav: searchParams.get("stav") ?? undefined,
      zalozka: searchParams.get("zalozka") ?? undefined,
      objednavky: searchParams.get("objednavky") ?? undefined,
      doplatek: searchParams.get("doplatek") ?? undefined,
      razeni: searchParams.get("razeni") ?? undefined,
      tag: selectedTags,
      ...Object.fromEntries((extraSelects ?? []).map((select) => [select.name, searchParams.get(select.name) ?? undefined])),
      ...overrides,
    };
    return next;
  }

  function push(overrides: Record<string, string | string[] | undefined>) {
    router.push(`${pathname}${buildSearchQuery(currentParams(overrides))}`);
  }

  const hasFilters =
    Boolean(query) ||
    Boolean(searchParams.get("kategorie")) ||
    Boolean(searchParams.get("typ")) ||
    Boolean(searchParams.get("divize")) ||
    Boolean(searchParams.get("lokace")) ||
    Boolean(searchParams.get("role")) ||
    Boolean(searchParams.get("tym")) ||
    Boolean(searchParams.get("nadrizeny")) ||
    Boolean(searchParams.get("razeni")) ||
    (extraSelects ?? []).some((select) => Boolean(searchParams.get(select.name))) ||
    selectedTags.length > 0;

  const mandatoryActive = searchParams.get("povinne") === "1";
  const pollsActive = searchParams.get("ankety") === "1";

  const mandatoryButton = showMandatoryToggle ? (
    <Button
      type="button"
      size="sm"
      variant={mandatoryActive ? "default" : "outline"}
      aria-pressed={mandatoryActive}
      className={
        mandatoryActive
          ? undefined
          : "border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
      }
      onClick={() => push({ povinne: mandatoryActive ? undefined : "1", ankety: undefined })}
    >
      {mandatoryLabel}
    </Button>
  ) : null;

  const pollsButton = showPollsToggle ? (
    <Button
      type="button"
      size="sm"
      variant="outline"
      aria-pressed={pollsActive}
      className={
        pollsActive
          ? "border-[var(--brand-accent)] bg-[var(--brand-accent)] text-[var(--brand-accent-foreground)] hover:bg-[var(--brand-accent)] hover:text-[var(--brand-accent-foreground)] hover:opacity-90"
          : "border-[var(--brand-accent)] bg-[var(--prose-highlight-accent)] text-[var(--brand-accent)] hover:bg-[var(--brand-accent)] hover:text-[var(--brand-accent-foreground)]"
      }
      onClick={() => push({ ankety: pollsActive ? undefined : "1", povinne: undefined, tag: [] })}
    >
      {pollsLabel}
    </Button>
  ) : null;

  return (
    <div className="mb-6 flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--filter-bar-border)] bg-[var(--filter-bar-bg)] p-3 sm:p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        {searchPlaceholder ? (
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">
            Hledat
            <Input
              key={query}
              defaultValue={query}
              placeholder={searchPlaceholder}
              className="bg-[var(--surface)]"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  push({ q: event.currentTarget.value.trim() || undefined });
                }
              }}
              onBlur={(event) => {
                const next = event.currentTarget.value.trim();
                if (next !== query) {
                  push({ q: next || undefined });
                }
              }}
            />
          </label>
        ) : null}
        {categories && categories.length > 0 ? (
          <label className="flex min-w-0 flex-col gap-1 text-[length:12px] font-medium leading-4 text-[var(--text-muted)] lg:w-48">
            Kategorie
            <select
              className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
              value={searchParams.get("kategorie") ?? ""}
              onChange={(event) => push({ kategorie: event.target.value || undefined })}
            >
              <option value="">Všechny kategorie</option>
              <option value={UNCATEGORIZED_CATEGORY_VALUE}>{UNCATEGORIZED_CATEGORY_LABEL}</option>
              {categories.map((category) => (
                <option key={category.value} value={category.value}>
                  {category.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {extraSelects?.map((select) => (
          <label
            key={select.name}
            className="flex min-w-0 flex-col gap-1 text-[length:12px] font-medium leading-4 text-[var(--text-muted)] lg:w-48"
          >
            {select.label}
            <select
              className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
              value={searchParams.get(select.name) ?? ""}
              onChange={(event) => push({ [select.name]: event.target.value || undefined })}
            >
              <option value="">{select.emptyLabel ?? "Vše"}</option>
              {select.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        {showViewToggle ? (
          <div className="flex gap-2">
            <Button type="button" size="sm" variant={view === "karty" ? "default" : "outline"} onClick={() => push({ zobrazeni: undefined })}>
              Karty
            </Button>
            <Button
              type="button"
              size="sm"
              variant={view === "seznam" ? "default" : "outline"}
              onClick={() => push({ zobrazeni: "seznam" })}
            >
              Seznam
            </Button>
          </div>
        ) : null}
      </div>
      {showMandatoryToggle || showPollsToggle || tags.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {mandatoryButton}
          {pollsButton}
          {tags.map((tag) => {
            const active = selectedTags.includes(tag.value);
            return (
              <Button
                key={tag.value}
                type="button"
                size="sm"
                variant={active ? "default" : "outline"}
                onClick={() => {
                  const next = active ? selectedTags.filter((item) => item !== tag.value) : [...selectedTags, tag.value];
                  push({ tag: next, ankety: undefined });
                }}
              >
                {tag.label}
              </Button>
            );
          })}
        </div>
      ) : null}
      {hasFilters ? (
        <div className="flex flex-wrap items-center gap-2">
          {selectedTags.map((slug) => {
            const tag = tags.find((item) => item.value === slug);
            return (
              <button
                key={slug}
                type="button"
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[length:12px] text-[var(--text-primary)]"
                onClick={() => push({ tag: selectedTags.filter((item) => item !== slug) })}
              >
                {tag?.label ?? slug}
                <X className="size-3" aria-hidden />
                <span className="sr-only">Odebrat štítek</span>
              </button>
            );
          })}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => router.push(mandatoryActive ? `${pathname}?povinne=1` : pathname)}
          >
            Zrušit filtry
          </Button>
        </div>
      ) : null}
    </div>
  );
}
