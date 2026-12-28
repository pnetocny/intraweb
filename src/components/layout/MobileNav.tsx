"use client";

import { Menu } from "lucide-react";
import type { NavItem } from "@/lib/navigation";
import { SidebarNav } from "@/components/layout/SidebarNav";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function MobileNav({ items }: { items: NavItem[] }) {
  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button type="button" variant="ghost" size="icon" aria-label="Otevřít menu" className="md:hidden" />
        }
      >
        <Menu className="size-5" aria-hidden />
      </SheetTrigger>
      <SheetContent side="left" className="w-[min(100%,20rem)] bg-[var(--surface-muted)] p-0">
        <SheetHeader className="border-b border-[var(--border)]">
          <SheetTitle>Menu</SheetTitle>
        </SheetHeader>
        <SidebarNav items={items} collapsed={false} />
      </SheetContent>
    </Sheet>
  );
}
