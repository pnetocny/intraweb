import type { PageOutlineItem } from "@/features/pages/page-outline";

export function PageOutlineNav({ items }: { items: PageOutlineItem[] }) {
  if (items.length === 0) {
    return null;
  }

  const list = (
    <ol className="flex flex-col gap-2">
      {items.map((item) => (
        <li key={item.id} className={item.level === 4 ? "pl-5" : item.level === 3 ? "pl-3" : undefined}>
          <a
            href={`#${item.id}`}
            className="text-[length:14px] leading-5 text-[var(--text-muted)] underline-offset-4 hover:text-[var(--brand-primary)] hover:underline"
          >
            {item.text}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <details className="mb-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-3 lg:hidden">
        <summary className="cursor-pointer text-[length:14px] font-semibold text-[var(--text-primary)]">Osnova stránky</summary>
        <div className="mt-3">{list}</div>
      </details>
      <nav
        aria-label="Osnova stránky"
        className="sticky top-[calc(var(--topbar-height)+16px)] hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4 lg:block"
      >
        <p className="mb-3 text-[length:14px] font-semibold text-[var(--text-primary)]">Osnova</p>
        {list}
      </nav>
    </>
  );
}
