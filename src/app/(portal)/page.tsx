export const instant = false;

import Link from "next/link";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listEnabledModules } from "@/lib/modules";
import { resolveDashboardLayout } from "@/lib/dashboard-layout";
import { WIDGET_MODULE, type WidgetKey } from "@/lib/dashboard-widgets";
import { DashboardBoard } from "@/features/dashboard/DashboardBoard";
import { listReaderArticles } from "@/features/news/article-service";
import { listPendingMandatoryArticles } from "@/features/news/mandatory-service";
import { listReaderDocuments } from "@/features/documents/document-service";

export default async function DashboardPage() {
  const user = await requirePortalUser();
  await requireEnabledModule("dashboard");
  const [enabledModules, widgets, articles, pending, documents] = await Promise.all([
    listEnabledModules(),
    resolveDashboardLayout(user),
    listReaderArticles(user),
    listPendingMandatoryArticles(user),
    listReaderDocuments(user),
  ]);

  const visibleKeys = (Object.keys(WIDGET_MODULE) as WidgetKey[]).filter((key) =>
    enabledModules.includes(WIDGET_MODULE[key]),
  );
  const quickLinks = documents.filter((document) => document.isQuickLink);
  const links = quickLinks.length > 0 ? quickLinks : documents.slice(0, 5);

  return (
    <div>
      <PageHeader title="Domů" description="Přehled intrawebu podle zapnutých modulů a vašich oprávnění." />
      <DashboardBoard
        initialWidgets={widgets}
        visibleKeys={visibleKeys}
        cards={{
          "mandatory-reads": (
            <div>
              <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Povinné k přečtení</h2>
              {pending.length === 0 ? (
                <p className="mt-2 text-[length:14px] text-[var(--text-muted)]">Nemáte žádné nepřečtené povinné aktuality.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {pending.map((article) => (
                    <li key={article.id}>
                      <Link href={`/aktuality/${article.slug}`} className="text-[var(--brand-primary)] underline-offset-4 hover:underline">
                        {article.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
          "latest-news": (
            <div>
              <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Poslední aktuality</h2>
              {articles.length === 0 ? (
                <EmptyState title="Žádné aktuality" description="Ve vaší audience teď nejsou žádné publikované články." />
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {articles.slice(0, 5).map((article) => (
                    <li key={article.id}>
                      <Link href={`/aktuality/${article.slug}`} className="text-[var(--brand-primary)] underline-offset-4 hover:underline">
                        {article.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
          "quick-links": (
            <div>
              <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Rychlé odkazy</h2>
              {links.length === 0 ? (
                <p className="mt-2 text-[length:14px] text-[var(--text-muted)]">Zatím tu nejsou žádné dokumenty k rychlému otevření.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {links.map((document) => (
                    <li key={document.id}>
                      <a
                        href={`/api/v1/documents/${document.id}/download`}
                        className="text-[var(--brand-primary)] underline-offset-4 hover:underline"
                      >
                        {document.title}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
          "attendance-today": (
            <PlaceholderCard title="Docházka dnes" text="Widget docházky bude napojený na Giriton v další fázi." />
          ),
          "calendar-upcoming": (
            <PlaceholderCard title="Nejbližší události" text="Widget kalendáře bude napojený na firemní kalendář v další fázi." />
          ),
          "people-newcomers": (
            <PlaceholderCard title="Noví kolegové" text="Přehled nových kolegů doplníme spolu s adresářem v této fázi jako kartu připravenou k rozšíření." />
          ),
          "merch-credit": (
            <PlaceholderCard title="Merch kredit" text="Zůstatek kreditu se zobrazí po spuštění merch modulu." />
          ),
          "chatbot-entry": (
            <PlaceholderCard title="AI Chatbot" text="Vstup do asistenta bude dostupný po napojení RAG v další fázi." />
          ),
        }}
      />
    </div>
  );
}

function PlaceholderCard({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">{title}</h2>
      <p className="mt-2 text-[length:14px] leading-5 text-[var(--text-muted)]">{text}</p>
    </div>
  );
}
