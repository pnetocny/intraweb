"use client";

import { useEffect, useState } from "react";
import type { PageOutlineItem } from "@/features/pages/page-outline";

function indentClass(level: PageOutlineItem["level"]): string {
  if (level === 3) {
    return "pl-5";
  }
  if (level === 2) {
    return "pl-2.5";
  }
  return "";
}

export function PageOutlineNav({ items }: { items: PageOutlineItem[] }) {
  const [activeId, setActiveId] = useState<string | null>(() => items[0]?.id ?? null);

  useEffect(() => {
    if (items.length === 0) {
      return;
    }
    const elements = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const topEntry = visible[0];
        if (topEntry?.target.id) {
          setActiveId(topEntry.target.id);
        }
      },
      {
        rootMargin: "-72px 0px -65% 0px",
        threshold: [0, 1],
      },
    );

    for (const element of elements) {
      observer.observe(element);
    }

    return () => {
      observer.disconnect();
    };
  }, [items]);

  if (items.length === 0) {
    return null;
  }

  function handleJump(id: string) {
    setActiveId(id);
  }

  const list = (
    <ol className="flex flex-col gap-1.5">
      {items.map((item) => {
        const isActive = activeId === item.id;
        return (
          <li key={item.id} className={indentClass(item.level)}>
            <a
              href={`#${item.id}`}
              onClick={() => handleJump(item.id)}
              aria-current={isActive ? "location" : undefined}
              className={
                isActive
                  ? "block rounded-[var(--radius-sm)] border-l-2 border-[var(--brand-primary)] bg-[var(--surface-muted)] px-2 py-1 text-[length:13px] font-semibold leading-5 text-[var(--brand-primary)]"
                  : `block rounded-[var(--radius-sm)] border-l-2 border-transparent px-2 py-1 leading-5 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--brand-primary)] ${
                      item.level === 1
                        ? "text-[length:14px] font-semibold text-[var(--text-primary)]"
                        : item.level === 2
                          ? "text-[length:13px] font-medium"
                          : "text-[length:13px]"
                    }`
              }
            >
              {item.text}
            </a>
          </li>
        );
      })}
    </ol>
  );

  return (
    <>
      <details className="mb-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-3 shadow-xs lg:hidden">
        <summary className="cursor-pointer text-[length:14px] font-semibold text-[var(--text-primary)]">
          Obsah stránky
        </summary>
        <div className="mt-3">{list}</div>
      </details>
      <nav
        aria-label="Obsah stránky"
        className="hidden max-h-[calc(100vh-var(--topbar-height)-32px)] overflow-y-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4 shadow-xs lg:block"
      >
        <p className="mb-3 text-[length:14px] font-semibold text-[var(--text-primary)]">Obsah stránky</p>
        {list}
      </nav>
    </>
  );
}
