"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import type { NavItem } from "@/lib/navigation";
import { NAV_ICONS } from "@/components/layout/nav-icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "cn";

const ADMIN_SECTION_IDS = new Set(["management", "settings"]);

function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function hasActiveChild(pathname: string, item: NavItem): boolean {
  return Boolean(
    item.children?.some(
      (child) => isActivePath(pathname, child.href) || hasActiveChild(pathname, child),
    ),
  );
}

function NestedNavItems({
  items,
  pathname,
  openPath,
  ancestorIds,
  isAdminSection,
  onToggle,
  onSelectBranch,
}: {
  items: NavItem[];
  pathname: string;
  openPath: string[];
  ancestorIds: string[];
  isAdminSection: boolean;
  onToggle: (ancestors: string[], id: string, currentlyOpen: boolean) => void;
  onSelectBranch: (nextPath: string[]) => void;
}) {
  const depth = ancestorIds.length;
  return (
    <div
      className={cn(
        "ml-4 flex flex-col gap-1 border-l pl-3",
        isAdminSection ? "border-[var(--sidebar-admin-border)]" : "border-[var(--border)]",
      )}
    >
      {items.map((child) => {
        const hasChildren = Boolean(child.children && child.children.length > 0);
        const open = hasChildren && openPath[depth] === child.id;
        const active = isActivePath(pathname, child.href);
        const childNextPath = hasChildren ? [...ancestorIds, child.id] : ancestorIds;

        return (
          <div key={child.id} className="flex flex-col gap-1">
            <div className="flex min-w-0 items-center">
              <Link
                href={child.href}
                title={child.title ?? child.label}
                data-analytics-type="NAV"
                data-analytics-label={child.label}
                onClick={() => onSelectBranch(childNextPath)}
                className={cn(
                  "min-w-0 flex-1 truncate rounded-[var(--radius)] px-2 py-1.5 text-[length:14px] leading-5 transition-colors",
                  isAdminSection
                    ? cn(
                        "text-[var(--sidebar-admin-text)] hover:bg-[var(--sidebar-admin-hover)] hover:text-[var(--sidebar-admin-accent)]",
                        active &&
                          "bg-[var(--sidebar-admin-active-bg)] font-semibold text-[var(--sidebar-admin-accent)]",
                      )
                    : cn(
                        "text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]",
                        active && "bg-[var(--surface)] font-semibold text-[var(--brand-primary)]",
                      ),
                )}
              >
                {child.label}
              </Link>
              {hasChildren ? (
                <button
                  type="button"
                  className={cn(
                    "rounded-[var(--radius)] p-1.5 transition-colors",
                    isAdminSection
                      ? "text-[var(--sidebar-admin-accent)] hover:bg-[var(--sidebar-admin-hover)]"
                      : "text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]",
                  )}
                  aria-expanded={open}
                  aria-label={open ? `Sbalit ${child.label}` : `Rozbalit ${child.label}`}
                  onClick={() => onToggle(ancestorIds, child.id, open)}
                >
                  <ChevronDown
                    className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")}
                    aria-hidden
                  />
                </button>
              ) : null}
            </div>
            {hasChildren && open && child.children ? (
              <NestedNavItems
                items={child.children}
                pathname={pathname}
                openPath={openPath}
                ancestorIds={[...ancestorIds, child.id]}
                isAdminSection={isAdminSection}
                onToggle={onToggle}
                onSelectBranch={onSelectBranch}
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
  // Všechny karty v menu jsou výchozí zavřené; ukládá se jen jedna aktuálně rozbalená cesta.
  const [openPath, setOpenPath] = useState<string[]>([]);

  function toggleItem(ancestors: string[], id: string, currentlyOpen: boolean) {
    if (currentlyOpen) {
      setOpenPath(ancestors);
      return;
    }
    setOpenPath([...ancestors, id]);
  }

  function selectBranch(nextPath: string[]) {
    setOpenPath(nextPath);
  }

  const readerItems = items.filter((item) => !ADMIN_SECTION_IDS.has(item.id));
  const adminItems = items.filter((item) => ADMIN_SECTION_IDS.has(item.id));

  function renderTopItem(item: NavItem, isAdminSection: boolean) {
    const Icon = NAV_ICONS[item.id] ?? NAV_ICONS.dashboard;
    const active = isActivePath(pathname, item.href) || hasActiveChild(pathname, item);
    const hasChildren = Boolean(item.children && item.children.length > 0);
    const open = hasChildren && !collapsed && openPath[0] === item.id;

    // Pro čistě sekční admin/editor karty (Správa obsahu / Nastavení aplikace)
    // rozbalí/sbalí celý řádek jedním kliknutím bez nechtěného přesměrování.
    if (isAdminSection && hasChildren && !collapsed) {
      return (
        <div key={item.id} className="flex flex-col gap-1">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => toggleItem([], item.id, open)}
            className={cn(
              "flex w-full min-w-0 items-center gap-3 rounded-[var(--radius)] px-2.5 py-2 text-left text-[length:14px] font-semibold leading-5 transition-colors",
              "text-[var(--sidebar-admin-accent)] hover:bg-[var(--sidebar-admin-hover)]",
              (active || open) && "bg-[var(--sidebar-admin-active-bg)]",
            )}
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            <ChevronDown
              className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")}
              aria-hidden
            />
          </button>
          {open && item.children ? (
            <NestedNavItems
              items={item.children}
              pathname={pathname}
              openPath={openPath}
              ancestorIds={[item.id]}
              isAdminSection
              onToggle={toggleItem}
              onSelectBranch={selectBranch}
            />
          ) : null}
        </div>
      );
    }

    const link = (
      <Link
        href={item.href}
        data-analytics-type="NAV"
        data-analytics-label={item.label}
        onClick={() => selectBranch(hasChildren && !collapsed ? [item.id] : [])}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3 rounded-[var(--radius)] px-3 py-2 text-[length:14px] font-semibold leading-5 transition-colors",
          collapsed && "justify-center px-0",
          isAdminSection
            ? cn(
                "text-[var(--sidebar-admin-accent)] hover:bg-[var(--sidebar-admin-hover)]",
                active && "bg-[var(--sidebar-admin-active-bg)]",
              )
            : cn(
                "text-[var(--text-primary)] hover:bg-[var(--surface)]",
                active && "bg-[var(--surface)] text-[var(--brand-primary)]",
              ),
        )}
      >
        <Icon className="size-5 shrink-0" aria-hidden />
        {collapsed ? (
          <span className="sr-only">{item.label}</span>
        ) : (
          <span className="truncate">{item.label}</span>
        )}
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
              className="rounded-[var(--radius)] p-2 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
              aria-expanded={open}
              aria-label={open ? `Sbalit ${item.label}` : `Rozbalit ${item.label}`}
              onClick={() => toggleItem([], item.id, open)}
            >
              <ChevronDown
                className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")}
                aria-hidden
              />
            </button>
          ) : null}
        </div>
        {hasChildren && !collapsed && open && item.children ? (
          <NestedNavItems
            items={item.children}
            pathname={pathname}
            openPath={openPath}
            ancestorIds={[item.id]}
            isAdminSection={false}
            onToggle={toggleItem}
            onSelectBranch={selectBranch}
          />
        ) : null}
      </div>
    );
  }

  return (
    <nav aria-label="Hlavní navigace" className="flex flex-1 flex-col gap-1 overflow-y-auto px-2 py-3">
      {readerItems.map((item) => renderTopItem(item, false))}

      {adminItems.length > 0 ? (
        <div
          aria-label="Administrace a správa obsahu"
          className={cn(
            "mt-3 flex flex-col gap-1",
            collapsed
              ? "border-t border-[var(--sidebar-admin-border)] pt-2"
              : "rounded-[var(--radius)] border border-[var(--sidebar-admin-border)] bg-[var(--sidebar-admin-bg)] p-1.5",
          )}
        >
          {!collapsed ? (
            <span className="px-2.5 pt-1 pb-0.5 text-[length:11px] font-semibold uppercase tracking-wide text-[var(--sidebar-admin-accent)]">
              Správa a nastavení
            </span>
          ) : null}
          {adminItems.map((item) => renderTopItem(item, true))}
        </div>
      ) : null}
    </nav>
  );
}
