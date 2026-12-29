"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { BottomBarItem, NavItem } from "@/lib/navigation";
import { TopBar } from "@/components/layout/TopBar";
import { Sidebar } from "@/components/layout/Sidebar";
import { BottomBar } from "@/components/layout/BottomBar";
import { CommandSearch } from "@/components/layout/CommandSearch";
import { ChatbotFab } from "@/components/layout/ChatbotFab";

export function PortalChrome({
  children,
  siteName,
  logoPath,
  userName,
  userEmail,
  userRole,
  navItems,
  bottomPrimary,
  moreNavItems,
  chatbotEnabled,
  devAuthEnabled,
}: {
  children: ReactNode;
  siteName: string;
  logoPath: string | null;
  userName: string;
  userEmail: string;
  userRole: string;
  navItems: NavItem[];
  bottomPrimary: BottomBarItem[];
  moreNavItems: NavItem[];
  chatbotEnabled: boolean;
  devAuthEnabled: boolean;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [isTablet, setIsTablet] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px) and (max-width: 1023px)");
    const sync = () => setIsTablet(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const sidebarCollapsed = isTablet || collapsed;

  return (
    <div className="flex min-h-full flex-1 flex-col bg-[var(--surface)]">
      <TopBar
        siteName={siteName}
        logoPath={logoPath}
        userName={userName}
        userEmail={userEmail}
        userRole={userRole}
        navItems={navItems}
        devAuthEnabled={devAuthEnabled}
        onOpenSearch={() => setSearchOpen(true)}
      />
      <div className="flex flex-1 pt-[var(--topbar-height)]">
        <Sidebar items={navItems} collapsed={sidebarCollapsed} onToggle={() => setCollapsed((value) => !value)} />
        <main className="mx-auto w-full max-w-[var(--content-max)] flex-1 px-4 py-6 pb-[calc(var(--bottombar-height)+24px)] md:pb-6">
          {children}
        </main>
      </div>
      <BottomBar primary={bottomPrimary} moreItems={moreNavItems} />
      {chatbotEnabled ? <ChatbotFab /> : null}
      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}
