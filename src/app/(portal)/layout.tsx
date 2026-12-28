import { Suspense, type ReactNode } from "react";
import { PortalChrome } from "@/components/layout/PortalChrome";
import { AppearanceStyle } from "@/components/layout/AppearanceStyle";
import { LoadingState } from "@/components/shared/LoadingState";
import { requirePortalUser } from "@/lib/portal-access";
import { listEnabledModules } from "@/lib/modules";
import { getSiteAppearance } from "@/lib/appearance";
import { buildBottomBar, buildSidebarNav } from "@/lib/navigation";
import { isDevAuthEnabled } from "@/lib/auth-mode";

export const instant = false;

async function AuthenticatedPortal({ children }: { children: ReactNode }) {
  const user = await requirePortalUser();
  const [enabledModules, appearance] = await Promise.all([listEnabledModules(), getSiteAppearance()]);
  const navItems = buildSidebarNav(user, enabledModules);
  const bottom = buildBottomBar(enabledModules);
  const primaryHrefs = new Set(bottom.primary.map((item) => item.href));
  const moreNavItems = navItems.filter((item) => !primaryHrefs.has(item.href));

  return (
    <>
      <AppearanceStyle tokens={appearance.tokens} />
      <PortalChrome
        siteName={appearance.siteName}
        userName={user.name}
        userEmail={user.email}
        userRole={user.role}
        navItems={navItems}
        bottomPrimary={bottom.primary}
        moreNavItems={moreNavItems}
        chatbotEnabled={enabledModules.includes("chatbot")}
        devAuthEnabled={isDevAuthEnabled()}
      >
        {children}
      </PortalChrome>
    </>
  );
}

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-[var(--content-max)] px-4 py-6">
          <LoadingState />
        </div>
      }
    >
      <AuthenticatedPortal>{children}</AuthenticatedPortal>
    </Suspense>
  );
}
