"use client";

import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MAX_TAGS_PER_ITEM, normalizeTagSlug } from "@/lib/tags";

type TagOption = { id: string; slug: string; name: string };

export function TagPicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const [available, setAvailable] = useState<TagOption[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/v1/tags", { signal: controller.signal, cache: "no-store" })
      .then((response) => response.json())
      .then((body: { data?: TagOption[] }) => {
        setAvailable(body.data ?? []);
      })
      .catch(() => {
        setAvailable([]);
      });
    return () => {
      controller.abort();
    };
  }, []);

  const selectedSlugs = useMemo(() => new Set(value.map((tag) => normalizeTagSlug(tag)).filter(Boolean)), [value]);

  const filteredAvailable = useMemo(() => {
    const query = draft.trim().toLocaleLowerCase("cs");
    const slugQuery = normalizeTagSlug(draft);
    return available
      .filter((tag) => !selectedSlugs.has(tag.slug))
      .filter((tag) => {
        if (!query) {
          return true;
        }
        return tag.name.toLocaleLowerCase("cs").includes(query) || (slugQuery ? tag.slug.includes(slugQuery) : false);
      })
      .sort((left, right) => left.name.localeCompare(right.name, "cs"));
  }, [available, draft, selectedSlugs]);

  function addTag(name: string) {
    const trimmed = name.trim();
    if (!trimmed) {
      return;
    }
    if (value.length >= MAX_TAGS_PER_ITEM) {
      setError("Na položku lze přiřadit nejvýše 5 štítků.");
      return;
    }
    const slug = normalizeTagSlug(trimmed);
    if (!slug) {
      setError("Štítek musí obsahovat písmena nebo číslice.");
      return;
    }
    if (selectedSlugs.has(slug) || value.some((tag) => tag.toLocaleLowerCase("cs") === trimmed.toLocaleLowerCase("cs"))) {
      setDraft("");
      return;
    }
    const existing = available.find((tag) => tag.slug === slug);
    setError(null);
    onChange([...value, existing?.name ?? trimmed]);
    setDraft("");
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[length:14px] font-medium leading-5 text-[var(--text-primary)]">Štítky (nejvýše 5)</p>
      {value.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {value.map((tag) => (
            <button
              key={tag}
              type="button"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-primary)] px-2.5 py-1 text-[length:12px] font-semibold text-[var(--brand-primary-foreground)]"
              onClick={() => onChange(value.filter((item) => item !== tag))}
            >
              {tag}
              <span aria-hidden>×</span>
              <span className="sr-only">Odebrat štítek {tag}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-[length:12px] text-[var(--text-muted)]">Zatím není vybraný žádný štítek.</p>
      )}
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addTag(draft);
            }
          }}
          placeholder="Filtrovat nebo přidat štítek"
          aria-label="Filtrovat nebo přidat štítek"
        />
        <Button type="button" variant="outline" onClick={() => addTag(draft)}>
          Přidat
        </Button>
      </div>
      {filteredAvailable.length > 0 ? (
        <div className="max-h-28 overflow-y-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-2">
          <div className="flex flex-wrap gap-1.5">
            {filteredAvailable.map((tag) => (
              <button
                key={tag.id}
                type="button"
                className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-[length:12px] text-[var(--text-primary)] hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
                onClick={() => addTag(tag.name)}
              >
                {tag.name}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-[length:12px] text-[var(--text-muted)]">
          {available.length === 0 ? "Zatím nejsou založené žádné štítky." : "Žádný další existující štítek neodpovídá filtru."}
        </p>
      )}
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
    </div>
  );
}
