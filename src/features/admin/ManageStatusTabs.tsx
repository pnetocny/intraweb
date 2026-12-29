import Link from "next/link";
import type { ManageStatusTab } from "@/lib/content-status";

const TABS: Array<{ id: ManageStatusTab; label: string }> = [
  { id: "vse", label: "Vše" },
  { id: "publikovane", label: "Publikované" },
  { id: "koncepty", label: "Koncepty" },
  { id: "archiv", label: "Archiv" },
  { id: "kos", label: "Koš" },
];

export function ManageStatusTabs({
  baseHref,
  active,
  counts,
  extraQuery,
}: {
  baseHref: string;
  active: ManageStatusTab;
  counts: Record<ManageStatusTab, number>;
  extraQuery?: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Stav obsahu">
      {TABS.map((tab) => {
        const params = new URLSearchParams(extraQuery ?? "");
        if (tab.id !== "vse") {
          params.set("stav", tab.id);
        } else {
          params.delete("stav");
        }
        const query = params.toString();
        const href = query ? `${baseHref}?${query}` : baseHref;
        const selected = active === tab.id;
        return (
          <Link
            key={tab.id}
            href={href}
            role="tab"
            aria-selected={selected}
            className={`rounded-[var(--radius)] border px-3 py-1.5 text-[length:14px] font-semibold ${
              selected
                ? "border-[var(--brand-primary)] bg-[var(--surface-muted)] text-[var(--brand-primary)]"
                : "border-[var(--border)] text-[var(--text-primary)]"
            }`}
          >
            {tab.label} ({counts[tab.id]})
          </Link>
        );
      })}
    </div>
  );
}
