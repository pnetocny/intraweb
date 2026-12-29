"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { tagFilterSearchParams } from "@/lib/tag-query";

export type TagFilterOption = {
  slug: string;
  name: string;
};

export function TagFilterBar({
  tags,
  selected,
}: {
  tags: TagFilterOption[];
  selected: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function toggle(slug: string) {
    const next = selected.includes(slug) ? selected.filter((item) => item !== slug) : [...selected, slug];
    router.push(`${pathname}${tagFilterSearchParams(next)}`);
  }

  if (tags.length === 0) {
    return null;
  }

  return (
    <div className="mb-4 flex flex-col gap-2">
      <p className="text-[length:14px] font-medium text-[var(--text-primary)]">Filtrovat podle štítků</p>
      <div className="flex flex-wrap gap-2">
        {tags.map((tag) => {
          const active = selected.includes(tag.slug);
          return (
            <Button
              key={tag.slug}
              type="button"
              size="sm"
              variant={active ? "default" : "outline"}
              onClick={() => toggle(tag.slug)}
            >
              {tag.name}
            </Button>
          );
        })}
        {selected.length > 0 ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => router.push(pathname)}>
            Zrušit filtr
          </Button>
        ) : null}
      </div>
      {selected.length > 0 ? (
        <p className="text-[length:12px] text-[var(--text-muted)]">
          Zobrazený obsah musí mít všechny vybrané štítky. Aktuální filtr je uložený v adrese
          {searchParams.toString() ? ` (${searchParams.toString()})` : ""}.
        </p>
      ) : null}
    </div>
  );
}

export function TagChip({
  href,
  name,
}: {
  href: string;
  name: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-[length:12px] text-[var(--text-primary)] hover:bg-[var(--surface)]"
    >
      {name}
    </Link>
  );
}
