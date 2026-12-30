export const instant = false;

import type { ReactNode } from "react";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listEnabledModules } from "@/lib/modules";
import { resolveDashboardLayout } from "@/lib/dashboard-layout";
import { WIDGET_MODULE, type WidgetKey } from "@/lib/dashboard-widgets";
import { DashboardBoard } from "@/features/dashboard/DashboardBoard";
import { listReaderArticles } from "@/features/news/article-service";
import { listPendingMandatoryArticles } from "@/features/news/mandatory-service";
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
import { prisma } from "@/lib/db";

export default async function DashboardPage() {
  const user = await requirePortalUser();
  await requireEnabledModule("dashboard");
  const [enabledModules, widgets, articles, pending, quickLinkData] = await Promise.all([
    listEnabledModules(),
    resolveDashboardLayout(user),
    listReaderArticles(user),
    listPendingMandatoryArticles(user),
    listQuickLinksForUser(user),
  ]);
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
  const latestArticles = articles.slice(0, 6);
  const coverRows =
    latestArticles.length === 0
      ? []
      : await prisma.article.findMany({
          where: { id: { in: latestArticles.map((article) => article.id) } },
          select: { id: true, coverPath: true, body: true },
        });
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
