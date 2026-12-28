"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { NavItem } from "@/lib/navigation";
import { SidebarNav } from "@/components/layout/SidebarNav";
import { Button } from "@/components/ui/button";

export function Sidebar({
  items,
  collapsed,
  onToggle,
}: {
  items: NavItem[];
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <aside
      className="sticky top-[var(--topbar-height)] hidden h-[calc(100vh-var(--topbar-height))] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface-muted)] md:flex"
      style={{ width: collapsed ? "var(--sidebar-width-collapsed)" : "var(--sidebar-width)" }}
    >
      <SidebarNav items={items} collapsed={collapsed} />
      <div className="hidden border-t border-[var(--border)] p-2 lg:block">
        <Button
          type="button"
          variant="ghost"
          className="w-full justify-center"
          onClick={onToggle}
          aria-label={collapsed ? "Rozbalit menu" : "Sbalit menu"}
        >
          {collapsed ? <PanelLeftOpen className="size-5" aria-hidden /> : <PanelLeftClose className="size-5" aria-hidden />}
          {collapsed ? null : <span>Sbalit</span>}
        </Button>
      </div>
    </aside>
  );
}
