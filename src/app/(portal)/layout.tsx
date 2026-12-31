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
import { loadVideoDurationMap } from "@/features/news/article-service";
import { resolveArticleCoverSrc } from "@/features/dashboard/article-cover";
import { hasAuthoredPublishedMandatoryArticle } from "@/features/admin/read-receipt-report";
import { listReaderPages } from "@/features/pages/page-service";
import { getMandatoryNewsSettings } from "@/lib/news-settings";
import { prisma } from "@/lib/db";
import { parseThemePreference } from "@/lib/theme";

export const instant = false;

async function AuthenticatedPortal({ children }: { children: ReactNode }) {
  const user = await requirePortalUser();
  const [enabledModules, appearance, pendingMandatory, pages, mandatorySettings, prefs, authoredMandatoryRead] =
    await Promise.all([
      listEnabledModules(),
      getSiteAppearance(),
      listPendingMandatoryArticles(user),
      listReaderPages(user),
      getMandatoryNewsSettings(),
      prisma.user.findUnique({
        where: { id: user.id },
        select: { themePreference: true },
      }),
      user.role === "EDITOR" ? hasAuthoredPublishedMandatoryArticle(user.id) : Promise.resolve(false),
    ]);
  const mandatoryVideoDurations = await loadVideoDurationMap(
    pendingMandatory.map((article) => article.coverVideoMediaId),
  );
  const navItems = buildSidebarNav(
    user,
    enabledModules,
    pages.map((page) => ({
      id: page.id,
      slug: page.slug,
      title: page.title,
      parentId: page.parentId,
      sortOrder: page.sortOrder,
      isHub: page.isHub,
    })),
    { authoredMandatoryRead },
  );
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
        userId={user.id}
        navItems={navItems}
        bottomPrimary={bottom.primary}
        moreNavItems={moreNavItems}
        chatbotEnabled={enabledModules.includes("chatbot")}
        devAuthEnabled={isDevAuthEnabled()}
        themePreference={parseThemePreference(prefs?.themePreference)}
        reminderMinutes={mandatorySettings.mandatoryReminderMinutes}
        countdownSeconds={mandatorySettings.mandatoryModalCountdownSeconds}
        pendingMandatory={pendingMandatory.map((article) => ({
          id: article.id,
          title: article.title,
          perex: article.perex,
          body: article.body,
          version: article.version,
          videoSrc: article.coverVideoMediaId ? `/api/v1/media/${article.coverVideoMediaId}` : null,
          videoPosterSrc: article.coverVideoMediaId ? resolveArticleCoverSrc(article) : null,
          videoDurationSeconds: article.coverVideoMediaId
            ? (mandatoryVideoDurations.get(article.coverVideoMediaId) ?? null)
            : null,
        }))}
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
