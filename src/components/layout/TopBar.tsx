"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Search, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { MobileNav } from "@/components/layout/MobileNav";
import { DevIdentitySwitcher } from "@/components/layout/DevIdentitySwitcher";
import { signOutAction } from "@/features/auth/auth-actions";
import { DASHBOARD_EDITOR_HREF } from "@/lib/dashboard-editor";
import type { NavItem } from "@/lib/navigation";

export function TopBar({
  siteName,
  logoPath,
  userName,
  userEmail,
  userRole,
  navItems,
  devAuthEnabled,
  onOpenSearch,
}: {
  siteName: string;
  logoPath: string | null;
  userName: string;
  userEmail: string;
  userRole: string;
  navItems: NavItem[];
  devAuthEnabled: boolean;
  onOpenSearch: () => void;
}) {
  const pathname = usePathname();
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; body: string; href: string | null }>>(
    [],
  );

  useEffect(() => {
    void fetch("/api/v1/notifications")
      .then((response) => response.json())
      .then((body: { data?: Array<{ id: string; title: string; body: string; href: string | null }> }) => {
        setNotifications(body.data ?? []);
      })
      .catch(() => {
        setNotifications([]);
      });
  }, [pathname]);

  const initials = userName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <header className="fixed inset-x-0 top-0 z-40 flex h-[var(--topbar-height)] items-center gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-3 md:px-4">
      <MobileNav items={navItems} />
      <Link
        href="/"
        className="flex shrink-0 items-center gap-2.5 text-[length:16px] font-[650] leading-6 text-[var(--brand-primary)]"
        aria-label={siteName}
      >
        {logoPath ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoPath} alt={siteName} className="h-5 w-auto" />
            <span className="hidden border-l border-[var(--border)] pl-2.5 text-[length:14px] font-semibold text-[var(--text-muted)] sm:inline">
              Intranet
            </span>
          </>
        ) : (
          siteName
        )}
      </Link>
      <button
        type="button"
        onClick={onOpenSearch}
        className="ml-auto hidden h-9 min-w-[220px] items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-left text-[length:14px] leading-5 text-[var(--text-muted)] md:flex"
      >
        <Search className="size-4" aria-hidden />
        <span className="flex-1">Hledat…</span>
        <kbd className="text-[length:12px] font-medium leading-4">Ctrl+K</kbd>
      </button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="ml-auto md:ml-0 md:hidden"
        aria-label="Hledat"
        onClick={onOpenSearch}
      >
        <Search className="size-5" aria-hidden />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button type="button" variant="ghost" size="icon" aria-label="Notifikace" />}
        >
          <Bell className="size-5" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Notifikace</DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {notifications.length === 0 ? (
            <p className="px-2 py-3 text-[length:14px] leading-5 text-[var(--text-muted)]">Nemáte žádné notifikace.</p>
          ) : (
            notifications.map((notification) => (
              <DropdownMenuItem
                key={notification.id}
                render={notification.href ? <Link href={notification.href} /> : undefined}
              >
                <span className="flex flex-col">
                  <span>{notification.title}</span>
                  <span className="text-[length:12px] text-[var(--text-muted)]">{notification.body}</span>
                </span>
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon" aria-label="Profil" />}>
          <Avatar size="sm">
            <AvatarFallback className="bg-[var(--brand-primary)] text-[var(--brand-primary-foreground)]">
              {initials || <UserRound className="size-4" aria-hidden />}
            </AvatarFallback>
          </Avatar>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80">
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              <span className="block text-[var(--text-primary)]">{userName}</span>
              <span className="block font-normal text-[var(--text-muted)]">
                {userEmail} · {userRole}
              </span>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          {devAuthEnabled ? (
            <div className="px-1 py-2">
              <DevIdentitySwitcher currentEmail={userEmail} redirectTo={pathname || "/"} />
            </div>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link href="/profil" />}>Moje údaje</DropdownMenuItem>
          <DropdownMenuItem render={<Link href={DASHBOARD_EDITOR_HREF} />}>Nastavení nástěnky</DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              void signOutAction();
            }}
          >
            Odhlásit
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
