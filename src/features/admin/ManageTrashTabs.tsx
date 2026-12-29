import Link from "next/link";

export function ManageTrashTabs({
  activeHref,
  trashHref,
  trash,
  trashCount,
}: {
  activeHref: string;
  trashHref: string;
  trash: boolean;
  trashCount: number;
}) {
  return (
    <div className="mb-4 flex flex-wrap gap-2">
      <Link
        href={activeHref}
        className={`rounded-[var(--radius)] border px-3 py-1.5 text-[length:14px] font-semibold ${
          trash
            ? "border-[var(--border)] text-[var(--text-primary)]"
            : "border-[var(--brand-primary)] bg-[var(--surface-muted)] text-[var(--brand-primary)]"
        }`}
      >
        Aktivní
      </Link>
      <Link
        href={trashHref}
        className={`rounded-[var(--radius)] border px-3 py-1.5 text-[length:14px] font-semibold ${
          trash
            ? "border-[var(--brand-primary)] bg-[var(--surface-muted)] text-[var(--brand-primary)]"
            : "border-[var(--border)] text-[var(--text-primary)]"
        }`}
      >
        Koš ({trashCount})
      </Link>
    </div>
  );
}
