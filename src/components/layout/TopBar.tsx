"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, LayoutDashboard, LogOut, Monitor, Moon, Search, Sun, UserRound } from "lucide-react";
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
import { NotificationBell } from "@/components/layout/NotificationBell";

const DevIdentitySwitcher = dynamic(
  () => import("@/components/layout/DevIdentitySwitcher").then((mod) => mod.DevIdentitySwitcher),
  { ssr: false },
);
import { ThemeLogo } from "@/components/layout/ThemeLogo";
import { signOutAction } from "@/features/auth/auth-actions";
import { DASHBOARD_EDITOR_HREF } from "@/lib/dashboard-editor";
import { saveThemePreference } from "@/lib/theme-client";
import type { ThemePreference } from "@/lib/theme";
import type { NavItem } from "@/lib/navigation";

export function TopBar({
  siteName,
  userName,
  userEmail,
  userRole,
  navItems,
  devAuthEnabled,
  themePreference,
  onOpenSearch,
  chatbotEnabled = false,
}: {
  siteName: string;
  userName: string;
  userEmail: string;
  userRole: string;
  navItems: NavItem[];
  devAuthEnabled: boolean;
  themePreference: ThemePreference;
  onOpenSearch: () => void;
  chatbotEnabled?: boolean;
}) {
  const pathname = usePathname();

  const initials = userName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  async function chooseTheme(preference: ThemePreference) {
    await saveThemePreference(preference);
  }

  return (
    <header className="fixed inset-x-0 top-0 z-40 flex h-[var(--topbar-height)] items-center gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-3 md:px-4">
      <MobileNav items={navItems} />
      <Link
        href="/"
        className="flex shrink-0 items-center gap-2.5 text-[length:16px] font-[650] leading-6 text-[var(--brand-primary)]"
        aria-label={siteName}
      >
        <ThemeLogo siteName={siteName} className="h-5 w-auto" />
        <span className="hidden border-l border-[var(--border)] pl-2.5 text-[length:14px] font-semibold text-[var(--text-muted)] sm:inline">
          Intranet
        </span>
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
      {chatbotEnabled ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label="Otevřít AI chatbota"
          nativeButton={false}
          render={<Link href="/asistent" />}
        >
          <Bot className="size-5" aria-hidden />
        </Button>
      ) : null}
      <NotificationBell />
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
          <DropdownMenuItem render={<Link href="/profil" />}>
            <UserRound className="size-4" aria-hidden />
            Moje údaje
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href={DASHBOARD_EDITOR_HREF} />}>
            <LayoutDashboard className="size-4" aria-hidden />
            Nastavení nástěnky
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Motiv</DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuItem onClick={() => void chooseTheme("light")}>
            <Sun className="size-4" aria-hidden />
            Světlý
            {themePreference === "light" ? <span className="ml-auto text-[length:12px] text-[var(--text-muted)]">aktivní</span> : null}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void chooseTheme("dark")}>
            <Moon className="size-4" aria-hidden />
            Tmavý
            {themePreference === "dark" ? <span className="ml-auto text-[length:12px] text-[var(--text-muted)]">aktivní</span> : null}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void chooseTheme("default")}>
            <Monitor className="size-4" aria-hidden />
            Podle výchozího
            {themePreference === "default" ? <span className="ml-auto text-[length:12px] text-[var(--text-muted)]">aktivní</span> : null}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              void signOutAction();
            }}
          >
            <LogOut className="size-4" aria-hidden />
            Odhlásit
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
