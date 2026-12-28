"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MAX_TAGS_PER_ITEM } from "@/lib/tags";

type TagOption = { id: string; slug: string; name: string };

export function TagInput({
  value,
  onChange,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const [suggestions, setSuggestions] = useState<TagOption[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      const response = await fetch(`/api/v1/tags?q=${encodeURIComponent(draft)}`, { signal: controller.signal });
      if (!response.ok) {
        return;
      }
      const body = (await response.json()) as { data?: TagOption[] };
      setSuggestions(body.data ?? []);
    }, 150);
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [draft]);

  function addTag(name: string) {
    const trimmed = name.trim();
    if (!trimmed) {
      return;
    }
    if (value.length >= MAX_TAGS_PER_ITEM) {
      setError("Na položku lze přiřadit nejvýše 5 štítků.");
      return;
    }
    if (value.some((tag) => tag.toLocaleLowerCase("cs") === trimmed.toLocaleLowerCase("cs"))) {
      setDraft("");
      return;
    }
    setError(null);
    onChange([...value, trimmed]);
    setDraft("");
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[length:14px] font-medium leading-5 text-[var(--text-primary)]">Štítky (nejvýše 5)</p>
      <div className="flex flex-wrap gap-2">
        {value.map((tag) => (
          <button
            key={tag}
            type="button"
            className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-[length:12px] text-[var(--text-primary)]"
            onClick={() => onChange(value.filter((item) => item !== tag))}
          >
            {tag} ×
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Začněte psát štítek"
          aria-label="Nový štítek"
        />
        <Button type="button" variant="outline" onClick={() => addTag(draft)}>
          Přidat
        </Button>
      </div>
      {suggestions.length > 0 ? (
        <ul className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)]">
          {suggestions.map((suggestion) => (
            <li key={suggestion.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-[length:14px] hover:bg-[var(--surface-muted)]"
                onClick={() => addTag(suggestion.name)}
              >
                {suggestion.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
    </div>
  );
}
