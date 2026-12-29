"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

type SearchHit = {
  id: string;
  label: string;
  href: string;
  group: string;
};

export function CommandSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/v1/search?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const body = (await response.json()) as {
          data?: SearchHit[];
          error?: { message: string };
        };
        if (!response.ok) {
          setError(body.error?.message ?? "Hledání se nezdařilo.");
          setHits([]);
          return;
        }
        setError(null);
        setHits(body.data ?? []);
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === "AbortError") {
          return;
        }
        setError("Hledání se nezdařilo.");
        setHits([]);
      }
    }, 150);

    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [open, query]);

  const groups = hits.reduce<Record<string, SearchHit[]>>((accumulator, hit) => {
    accumulator[hit.group] = accumulator[hit.group] ?? [];
    accumulator[hit.group].push(hit);
    return accumulator;
  }, {});

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Hledat" description="Hledání v intrawebu">
      <Command>
        <CommandInput
          placeholder="Hledat v zapnutých modulech…"
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          <CommandEmpty>{error ?? "Nic jsme nenašli."}</CommandEmpty>
          {Object.entries(groups).map(([group, items]) => (
            <CommandGroup key={group} heading={group}>
              {items.map((item) => (
                <CommandItem
                  key={item.id}
                  value={`${item.label} ${item.href}`}
                  onSelect={() => {
                    onOpenChange(false);
                    router.push(item.href);
                  }}
                >
                  {item.label}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
