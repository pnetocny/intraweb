"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import type { BottomBarItem, NavItem } from "@/lib/navigation";
import { NAV_ICONS } from "@/components/layout/nav-icons";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { SidebarNav } from "@/components/layout/SidebarNav";
import { cn } from "cn";

export function BottomBar({
  primary,
  moreItems,
}: {
  primary: BottomBarItem[];
  moreItems: NavItem[];
}) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mobilní navigace"
      className="fixed inset-x-0 bottom-0 z-40 flex h-[var(--bottombar-height)] border-t border-[var(--border)] bg-[var(--surface)] md:hidden"
    >
      {primary.map((item) => {
        const Icon = NAV_ICONS[item.id] ?? NAV_ICONS.dashboard;
        const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.id}
            href={item.href}
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-0.5 text-[length:12px] font-medium leading-4 text-[var(--text-muted)]",
              active && "text-[var(--brand-primary)]",
            )}
          >
            <Icon className="size-5" aria-hidden />
            {item.label}
          </Link>
        );
      })}
      <Sheet>
        <SheetTrigger
          render={
            <button
              type="button"
              className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[length:12px] font-medium leading-4 text-[var(--text-muted)]"
            />
          }
        >
          <MoreHorizontal className="size-5" aria-hidden />
          Více
        </SheetTrigger>
        <SheetContent side="bottom" className="max-h-[80vh] bg-[var(--surface)]">
          <SheetHeader>
            <SheetTitle>Další moduly</SheetTitle>
          </SheetHeader>
          <SidebarNav items={moreItems} collapsed={false} />
        </SheetContent>
      </Sheet>
    </nav>
  );
}
