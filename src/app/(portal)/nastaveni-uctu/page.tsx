export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requirePortalUser } from "@/lib/portal-access";
import { prisma } from "@/lib/db";
import { parseThemePreference } from "@/lib/theme";
import { listEnabledModules } from "@/lib/modules";
import { hasUserCustomDashboardLayout, resolveDashboardLayout } from "@/lib/dashboard-layout";
import { WIDGET_MODULE, type WidgetKey } from "@/lib/dashboard-widgets";
import { listQuickLinksForUser } from "@/features/dashboard/quick-link-service";
import { AccountSettingsBoard } from "@/features/account/AccountSettingsBoard";

export default async function AccountSettingsPage() {
  const user = await requirePortalUser();
  const [prefs, enabledModules, widgets, hasCustomLayout, quickLinkData] = await Promise.all([
    prisma.user.findUnique({
      where: { id: user.id },
      select: {
        themePreference: true,
        inAppNotificationsEnabled: true,
        hideReadNewsOnHome: true,
      },
    }),
    listEnabledModules(),
    resolveDashboardLayout(user),
    hasUserCustomDashboardLayout(user.id),
    listQuickLinksForUser(user),
  ]);

  const dashboardEnabled = enabledModules.includes("dashboard");
  const newsEnabled = enabledModules.includes("news");
  const visibleWidgetKeys = (Object.keys(WIDGET_MODULE) as WidgetKey[]).filter((key) =>
    enabledModules.includes(WIDGET_MODULE[key]),
  );

  return (
    <div>
      <PageHeader
        title="Nastavení"
        description="Vzhled, uspořádání domovské stránky, osobní rychlé odkazy a notifikace vašeho účtu."
      />
      <AccountSettingsBoard
        initialTheme={parseThemePreference(prefs?.themePreference)}
        initialNotifications={prefs?.inAppNotificationsEnabled !== false}
        initialHideReadNews={prefs?.hideReadNewsOnHome === true}
        dashboardEnabled={dashboardEnabled}
        newsEnabled={newsEnabled}
        initialWidgets={widgets}
        visibleWidgetKeys={visibleWidgetKeys}
        initialHasCustomLayout={hasCustomLayout}
        quickLinksManage={{
          company: quickLinkData.company.map((link) => ({
            id: link.id,
            title: link.title,
            url: link.url,
            icon: link.icon,
            isForced: link.isForced,
            hidden: link.hidden,
            scope: link.scope,
          })),
          personal: quickLinkData.personal.map((link) => ({
            id: link.id,
            title: link.title,
            url: link.url,
            icon: link.icon,
            isForced: link.isForced,
            hidden: link.hidden,
            scope: link.scope,
          })),
        }}
      />
    </div>
  );
}
