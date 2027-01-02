"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { BottomBarItem, NavItem } from "@/lib/navigation";
import { TopBar } from "@/components/layout/TopBar";
import { Sidebar } from "@/components/layout/Sidebar";
import { BottomBar } from "@/components/layout/BottomBar";
import { CommandSearch } from "@/components/layout/CommandSearch";
import { ChatbotFab } from "@/components/layout/ChatbotFab";
import { SectionBreadcrumb } from "@/components/layout/SectionBreadcrumb";
import { ThemeRuntime } from "@/components/layout/ThemeRuntime";
import { AnalyticsTracker } from "@/features/analytics/AnalyticsTracker";
import { MandatoryReadExperience, type PendingMandatoryArticle } from "@/features/news/MandatoryReadGate";
import type { ThemePreference } from "@/lib/theme";

export function PortalChrome({
  children,
  siteName,
  userName,
  userEmail,
  userRole,
  userId,
  navItems,
  bottomPrimary,
  moreNavItems,
  chatbotEnabled,
  devAuthEnabled,
  themePreference,
  reminderMinutes,
  countdownSeconds,
  pendingMandatory,
}: {
  children: ReactNode;
  siteName: string;
  userName: string;
  userEmail: string;
  userRole: string;
  userId: string;
  navItems: NavItem[];
  bottomPrimary: BottomBarItem[];
  moreNavItems: NavItem[];
  chatbotEnabled: boolean;
  devAuthEnabled: boolean;
  themePreference: ThemePreference;
  reminderMinutes: number;
  countdownSeconds: number;
  pendingMandatory: PendingMandatoryArticle[];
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
      <ThemeRuntime serverPreference={themePreference} />
      <AnalyticsTracker />
      <TopBar
        siteName={siteName}
        userName={userName}
        userEmail={userEmail}
        userRole={userRole}
        navItems={navItems}
        devAuthEnabled={devAuthEnabled}
        onOpenSearch={() => setSearchOpen(true)}
        chatbotEnabled={chatbotEnabled}
      />
      <div className="flex flex-1 pt-[var(--topbar-height)]">
        <Sidebar items={navItems} collapsed={sidebarCollapsed} onToggle={() => setCollapsed((value) => !value)} />
        <div className="flex min-w-0 flex-1 flex-col">
          <MandatoryReadExperience
            userId={userId}
            reminderMinutes={reminderMinutes}
            countdownSeconds={countdownSeconds}
            articles={pendingMandatory}
          />
          <main className="mx-auto min-w-0 w-full max-w-[var(--content-max)] flex-1 overflow-x-clip px-4 py-6 pb-[calc(var(--bottombar-height)+24px)] md:pb-24">
            <SectionBreadcrumb />
            {children}
          </main>
        </div>
      </div>
      <BottomBar primary={bottomPrimary} moreItems={moreNavItems} />
      {chatbotEnabled ? <ChatbotFab userId={userId} /> : null}
      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}
