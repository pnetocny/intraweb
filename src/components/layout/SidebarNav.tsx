"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronDown } from "lucide-react";
import type { NavItem } from "@/lib/navigation";
import { NAV_ICONS } from "@/components/layout/nav-icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "cn";

function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isManagementPath(pathname: string): boolean {
  return pathname === "/sprava" || pathname.startsWith("/sprava/") || pathname === "/nastaveni" || pathname.startsWith("/nastaveni/");
}

export function SidebarNav({
  items,
  collapsed,
}: {
  items: NavItem[];
  collapsed: boolean;
}) {
  const pathname = usePathname();
  const managementDefaultOpen = isManagementPath(pathname);
  const [prevPathname, setPrevPathname] = useState(pathname);
  const [managementOpen, setManagementOpen] = useState(managementDefaultOpen);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setManagementOpen(managementDefaultOpen);
  }

  return (
    <nav aria-label="Hlavní navigace" className="flex flex-1 flex-col gap-1 overflow-y-auto px-2 py-3">
      {items.map((item) => {
        const Icon = NAV_ICONS[item.id] ?? NAV_ICONS.dashboard;
        const active = isActivePath(pathname, item.href) || item.children?.some((child) => isActivePath(pathname, child.href));
        const link = (
          <Link
            href={item.href}
            className={cn(
              "flex items-center gap-3 rounded-[var(--radius)] px-3 py-2 text-[length:14px] font-semibold leading-5 text-[var(--text-primary)] hover:bg-[var(--surface)]",
              collapsed && "justify-center px-0",
              active && "bg-[var(--surface)] text-[var(--brand-primary)]",
            )}
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            {collapsed ? <span className="sr-only">{item.label}</span> : <span>{item.label}</span>}
          </Link>
        );

        if (item.id === "management" && !collapsed) {
          return (
            <Collapsible.Root
              key={item.id}
              open={managementOpen}
              onOpenChange={setManagementOpen}
              className="flex flex-col gap-1"
            >
              <Collapsible.Trigger
                className={cn(
                  "flex w-full items-center gap-3 rounded-[var(--radius)] px-3 py-2 text-left text-[length:14px] font-semibold leading-5 text-[var(--text-primary)] hover:bg-[var(--surface)]",
                  active && "bg-[var(--surface)] text-[var(--brand-primary)]",
                )}
              >
                <Icon className="size-5 shrink-0" aria-hidden />
                <span className="flex-1">{item.label}</span>
                <ChevronDown
                  className={cn("size-4 shrink-0 transition-transform", managementOpen && "rotate-180")}
                  aria-hidden
                />
              </Collapsible.Trigger>
              <Collapsible.Panel className="ml-4 flex flex-col gap-1 overflow-hidden border-l border-[var(--border)] pl-3 [&[hidden]]:hidden">
                {item.children?.map((child) => (
                  <Link
                    key={child.id}
                    href={child.href}
                    className={cn(
                      "rounded-[var(--radius)] px-2 py-1.5 text-[length:14px] leading-5 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]",
                      isActivePath(pathname, child.href) && "text-[var(--brand-primary)]",
                    )}
                  >
                    {child.label}
                  </Link>
                ))}
              </Collapsible.Panel>
            </Collapsible.Root>
          );
        }

        return (
          <div key={item.id} className="flex flex-col gap-1">
            {collapsed ? (
              <Tooltip>
                <TooltipTrigger render={link} />
                <TooltipContent side="right">{item.label}</TooltipContent>
              </Tooltip>
            ) : (
              link
            )}
            {!collapsed && item.children && item.children.length > 0 ? (
              <div className="ml-4 flex flex-col gap-1 border-l border-[var(--border)] pl-3">
                {item.children.map((child) => (
                  <Link
                    key={child.id}
                    href={child.href}
                    className={cn(
                      "rounded-[var(--radius)] px-2 py-1.5 text-[length:14px] leading-5 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]",
                      isActivePath(pathname, child.href) && "text-[var(--brand-primary)]",
                    )}
                  >
                    {child.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}
