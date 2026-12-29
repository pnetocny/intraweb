import { Suspense, type ReactNode } from "react";
import { PortalChrome } from "@/components/layout/PortalChrome";
import { AppearanceStyle } from "@/components/layout/AppearanceStyle";
import { LoadingState } from "@/components/shared/LoadingState";
import { requirePortalUser } from "@/lib/portal-access";
import { listEnabledModules } from "@/lib/modules";
import { getSiteAppearance } from "@/lib/appearance";
import { buildBottomBar, buildSidebarNav } from "@/lib/navigation";
import { isDevAuthEnabled } from "@/lib/auth-mode";
import { listPendingMandatoryArticles } from "@/features/news/mandatory-service";
import { MandatoryReadGate } from "@/features/news/MandatoryReadGate";

export const instant = false;

async function AuthenticatedPortal({ children }: { children: ReactNode }) {
  const user = await requirePortalUser();
  const [enabledModules, appearance, pendingMandatory] = await Promise.all([
    listEnabledModules(),
    getSiteAppearance(),
    listPendingMandatoryArticles(user),
  ]);
  const navItems = buildSidebarNav(user, enabledModules);
  const bottom = buildBottomBar(enabledModules);
  const primaryHrefs = new Set(bottom.primary.map((item) => item.href));
  const moreNavItems = navItems.filter((item) => !primaryHrefs.has(item.href));
  const pending = pendingMandatory[0];

  return (
    <>
      <AppearanceStyle tokens={appearance.tokens} />
      <PortalChrome
        siteName={appearance.siteName}
        logoPath={appearance.logoPath}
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
        {pending ? (
          <MandatoryReadGate
            article={{
              id: pending.id,
              title: pending.title,
              perex: pending.perex,
              body: pending.body,
              version: pending.version,
            }}
          />
        ) : null}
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
