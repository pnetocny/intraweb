export const instant = false;

import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listEnabledModules } from "@/lib/modules";
import { resolveDashboardLayout } from "@/lib/dashboard-layout";
import { WIDGET_MODULE, type WidgetKey } from "@/lib/dashboard-widgets";
import { DashboardBoard } from "@/features/dashboard/DashboardBoard";
import { listReaderArticles, loadVideoDurationMap } from "@/features/news/article-service";
import { listPendingMandatoryArticles } from "@/features/news/mandatory-service";
import { filterLatestArticlesForHome, listReadArticleKeys } from "@/features/news/article-read-service";
import { getFeaturedHomePoll } from "@/features/polls/poll-service";
import { listQuickLinksForUser } from "@/features/dashboard/quick-link-service";
import { loadAttendanceToday } from "@/lib/adapters/giriton";
import { loadCalendarEvents, upcomingEvents } from "@/lib/adapters/calendar";
import { AttendanceTodayWidget } from "@/features/dashboard/AttendanceTodayWidget";
import { CalendarUpcomingWidget } from "@/features/dashboard/CalendarUpcomingWidget";
import { MerchCreditWidget } from "@/features/dashboard/MerchCreditWidget";
import { LatestNewsWidget } from "@/features/dashboard/LatestNewsWidget";
import { QuickLinksWidget } from "@/features/dashboard/QuickLinksWidget";
import { MandatoryReadsWidget } from "@/features/dashboard/MandatoryReadsWidget";
import { PeopleNewcomersWidget } from "@/features/dashboard/PeopleNewcomersWidget";
import { ChatbotEntryWidget } from "@/features/dashboard/ChatbotEntryWidget";
import { resolveArticleCoverSrc } from "@/features/dashboard/article-cover";
import { canManageGlobalQuickLinks } from "@/lib/quick-link-access";
import { getCreditBalance } from "@/features/merch/merch-credits";
import { getHomeSettings } from "@/lib/home-settings";
import { DASHBOARD_EDITOR_PARAM, isDashboardEditorOpen } from "@/lib/dashboard-editor";
import { firstSearchParam } from "@/lib/content-query";
import { prisma } from "@/lib/db";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ nastenka?: string | string[] }>;
}) {
  const user = await requirePortalUser();
  await requireEnabledModule("dashboard");
  const rawParams = searchParams ? await searchParams : undefined;
  if (isDashboardEditorOpen(firstSearchParam(rawParams?.[DASHBOARD_EDITOR_PARAM]) || null)) {
    redirect("/nastaveni-uctu#nastenka");
  }

  const [enabledModules, widgets, articles, pending, quickLinkData, homeSettings, userPrefs, featuredPoll] = await Promise.all([
    listEnabledModules(),
    resolveDashboardLayout(user),
    listReaderArticles(user),
    listPendingMandatoryArticles(user),
    listQuickLinksForUser(user),
    getHomeSettings(),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { hideReadNewsOnHome: true },
    }),
    getFeaturedHomePoll(user),
  ]);
  const hideReadNewsOnHome = userPrefs?.hideReadNewsOnHome === true;
  const readKeys = hideReadNewsOnHome ? await listReadArticleKeys(user.id, articles) : new Set<string>();
  const { items: latestArticles, allHiddenAsRead } = filterLatestArticlesForHome({
    articles,
    hideReadNewsOnHome,
    readKeys,
    limit: homeSettings.latestNewsLimit,
  });

  const attendanceEnabled = enabledModules.includes("attendance");
  const calendarEnabled = enabledModules.includes("calendar");
  const merchEnabled = enabledModules.includes("merch");
  const peopleEnabled = enabledModules.includes("people");
  const [attendanceToday, calendarUpcoming, merchBalance, newcomers] = await Promise.all([
    attendanceEnabled ? loadAttendanceToday(user.email) : Promise.resolve(null),
    calendarEnabled ? loadCalendarEvents({ id: user.id, email: user.email }) : Promise.resolve(null),
    merchEnabled ? getCreditBalance(user.id) : Promise.resolve(null),
    peopleEnabled
      ? prisma.user.findMany({
          where: { isActive: true },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            name: true,
            groups: { include: { group: { select: { name: true } } } },
          },
        })
      : Promise.resolve([]),
  ]);

  const visibleKeys = (Object.keys(WIDGET_MODULE) as WidgetKey[]).filter((key) =>
    enabledModules.includes(WIDGET_MODULE[key]),
  );
  const [coverRows, videoDurations] = await Promise.all([
    latestArticles.length === 0
      ? Promise.resolve([])
      : prisma.article.findMany({
          where: { id: { in: latestArticles.map((article) => article.id) } },
          select: { id: true, coverPath: true, coverVideoMediaId: true, body: true },
        }),
    loadVideoDurationMap(latestArticles.map((article) => article.coverVideoMediaId)),
  ]);
  const covers = new Map(coverRows.map((row) => [row.id, resolveArticleCoverSrc(row)]));
  const cards: Partial<Record<WidgetKey, ReactNode>> = {};
  const showMandatoryEmptyStrip = visibleKeys.includes("mandatory-reads") && pending.length === 0;

  if (visibleKeys.includes("mandatory-reads") && pending.length > 0) {
    cards["mandatory-reads"] = (
      <MandatoryReadsWidget
        articles={pending.map((article) => ({
          id: article.id,
          slug: article.slug,
          title: article.title,
          perex: article.perex,
        }))}
      />
    );
  }
  if (visibleKeys.includes("latest-news")) {
    cards["latest-news"] = (
      <LatestNewsWidget
        allHiddenAsRead={allHiddenAsRead}
        featuredPoll={featuredPoll}
        articles={latestArticles.map((article) => ({
          id: article.id,
          slug: article.slug,
          title: article.title,
          perex: article.perex,
          publishedAt: article.publishedAt,
          updatedAt: article.updatedAt,
          categoryName: article.category.name,
          tagNames: article.tags.map((row) => row.tag.name),
          coverSrc: covers.get(article.id) ?? null,
          videoSrc: article.coverVideoMediaId ? `/api/v1/media/${article.coverVideoMediaId}` : null,
          videoDurationSeconds: article.coverVideoMediaId
            ? (videoDurations.get(article.coverVideoMediaId) ?? null)
            : null,
        }))}
      />
    );
  }
  if (visibleKeys.includes("quick-links")) {
    cards["quick-links"] = (
      <QuickLinksWidget
        canManageGlobal={canManageGlobalQuickLinks(user)}
        links={quickLinkData.visible.map((link) => ({
          id: link.id,
          title: link.title,
          url: link.url,
          icon: link.icon,
          scope: link.scope,
        }))}
      />
    );
  }
  if (attendanceToday) {
    cards["attendance-today"] = <AttendanceTodayWidget result={attendanceToday} />;
  }
  if (calendarUpcoming) {
    cards["calendar-upcoming"] = (
      <CalendarUpcomingWidget
        events={upcomingEvents(calendarUpcoming.data, 5)}
        mock={calendarUpcoming.mock}
        message={calendarUpcoming.message}
      />
    );
  }
  if (visibleKeys.includes("people-newcomers")) {
    cards["people-newcomers"] = (
      <PeopleNewcomersWidget
        people={newcomers.map((person) => ({
          id: person.id,
          name: person.name,
          groups: person.groups.map((membership) => membership.group.name).join(" · "),
        }))}
      />
    );
  }
  if (visibleKeys.includes("merch-credit") && merchBalance !== null) {
    cards["merch-credit"] = <MerchCreditWidget balance={merchBalance} />;
  }
  if (visibleKeys.includes("chatbot-entry")) {
    cards["chatbot-entry"] = <ChatbotEntryWidget />;
  }

  return (
    <DashboardBoard
      initialWidgets={widgets}
      visibleKeys={visibleKeys}
      cards={cards}
      showMandatoryEmptyStrip={showMandatoryEmptyStrip}
      homeHero={homeSettings.hero.url ? homeSettings.hero : null}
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
  );
}
