"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import type { NavItem } from "@/lib/navigation";
import { NAV_ICONS } from "@/components/layout/nav-icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "cn";

const NAV_OPEN_KEY = "intraweb-nav-open";
const NAV_OPEN_EVENT = "intraweb-nav-open";

function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function hasActiveChild(pathname: string, item: NavItem): boolean {
  return Boolean(
    item.children?.some((child) => isActivePath(pathname, child.href) || hasActiveChild(pathname, child)),
  );
}

function parseStoredOpen(raw: string | null): Record<string, boolean> {
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "boolean") {
        result[key] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function subscribeNavOpen(onStoreChange: () => void): () => void {
  window.addEventListener(NAV_OPEN_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(NAV_OPEN_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function getNavOpenSnapshot(): string {
  try {
    return localStorage.getItem(NAV_OPEN_KEY) ?? "{}";
  } catch {
    return "{}";
  }
}

function writeNavOpen(next: Record<string, boolean>): void {
  try {
    localStorage.setItem(NAV_OPEN_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(NAV_OPEN_EVENT));
  } catch {
    // Úložiště menu není povinné.
  }
}

function NestedNavItems({
  items,
  pathname,
  stored,
  sessionOpen,
  onToggle,
}: {
  items: NavItem[];
  pathname: string;
  stored: Record<string, boolean>;
  sessionOpen: Record<string, boolean>;
  onToggle: (id: string, currentlyOpen: boolean) => void;
}) {
  return (
    <div className="ml-4 flex flex-col gap-1 border-l border-[var(--border)] pl-3">
      {items.map((child) => {
        const hasChildren = Boolean(child.children && child.children.length > 0);
        const branchActive = hasActiveChild(pathname, child) || (hasChildren && isActivePath(pathname, child.href));
        const storedOpen = sessionOpen[child.id] ?? stored[child.id];
        const open = hasChildren ? (branchActive ? true : (storedOpen ?? false)) : false;
        return (
          <div key={child.id} className="flex flex-col gap-1">
            <div className="flex min-w-0 items-center">
              <Link
                href={child.href}
                title={child.title ?? child.label}
                className={cn(
                  "min-w-0 flex-1 truncate rounded-[var(--radius)] px-2 py-1.5 text-[length:14px] leading-5 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]",
                  isActivePath(pathname, child.href) && "text-[var(--brand-primary)]",
                )}
              >
                {child.label}
              </Link>
              {hasChildren ? (
                <button
                  type="button"
                  className="rounded-[var(--radius)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
                  aria-expanded={open}
                  aria-label={open ? `Sbalit ${child.label}` : `Rozbalit ${child.label}`}
                  onClick={() => onToggle(child.id, open)}
                >
                  <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
                </button>
              ) : null}
            </div>
            {hasChildren && open && child.children ? (
              <NestedNavItems
                items={child.children}
                pathname={pathname}
                stored={stored}
                sessionOpen={sessionOpen}
                onToggle={onToggle}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function SidebarNav({
  items,
  collapsed,
}: {
  items: NavItem[];
  collapsed: boolean;
}) {
  const pathname = usePathname();
  const storedRaw = useSyncExternalStore(subscribeNavOpen, getNavOpenSnapshot, () => "{}");
  const stored = parseStoredOpen(storedRaw);
  const [sessionOpen, setSessionOpen] = useState<Record<string, boolean>>({});

  function toggle(id: string, currentlyOpen: boolean) {
    const next = { ...stored, ...sessionOpen, [id]: !currentlyOpen };
    setSessionOpen(next);
    writeNavOpen(next);
  }

  return (
    <nav aria-label="Hlavní navigace" className="flex flex-1 flex-col gap-1 overflow-y-auto px-2 py-3">
      {items.map((item) => {
        const Icon = NAV_ICONS[item.id] ?? NAV_ICONS.dashboard;
        const active = isActivePath(pathname, item.href) || hasActiveChild(pathname, item);
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const branchActive = hasActiveChild(pathname, item) || (hasChildren && isActivePath(pathname, item.href));
        const storedOpen = sessionOpen[item.id] ?? stored[item.id];
        const open = hasChildren && !collapsed ? (branchActive ? true : (storedOpen ?? false)) : false;
        const link = (
          <Link
            href={item.href}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-3 rounded-[var(--radius)] px-3 py-2 text-[length:14px] font-semibold leading-5 text-[var(--text-primary)] hover:bg-[var(--surface)]",
              collapsed && "justify-center px-0",
              active && "bg-[var(--surface)] text-[var(--brand-primary)]",
            )}
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
          </Link>
        );

        return (
          <div key={item.id} className="flex flex-col gap-1">
            <div className="flex items-center">
              {collapsed ? (
                <Tooltip>
                  <TooltipTrigger render={link} />
                  <TooltipContent side="right">{item.label}</TooltipContent>
                </Tooltip>
              ) : (
                link
              )}
              {hasChildren && !collapsed ? (
                <button
                  type="button"
                  className="rounded-[var(--radius)] p-2 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
                  aria-expanded={open}
                  aria-label={open ? `Sbalit ${item.label}` : `Rozbalit ${item.label}`}
                  onClick={() => toggle(item.id, open)}
                >
                  <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
                </button>
              ) : null}
            </div>
            {hasChildren && !collapsed && open && item.children ? (
              <NestedNavItems
                items={item.children}
                pathname={pathname}
                stored={stored}
                sessionOpen={sessionOpen}
                onToggle={toggle}
              />
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}
