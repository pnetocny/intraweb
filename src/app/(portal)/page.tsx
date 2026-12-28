export const instant = false;

import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { isModuleEnabled } from "@/lib/modules";
import Link from "next/link";

export default async function DashboardPage() {
  await requirePortalUser();
  await requireEnabledModule("dashboard");
  const newsEnabled = await isModuleEnabled("news");
  const documentsEnabled = await isModuleEnabled("documents");

  return (
    <div>
      <PageHeader title="Domů" description="Přehled intrawebu podle zapnutých modulů a vašich oprávnění." />
      <div className="grid gap-4 md:grid-cols-2">
        {newsEnabled ? (
          <EmptyState
            title="Povinné k přečtení"
            description="Nemáte žádné nepřečtené povinné aktuality k zobrazení v tomto přehledu."
            action={
              <Link
                href="/aktuality/povinne"
                className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
              >
                Otevřít povinné čtení
              </Link>
            }
          />
        ) : null}
        {newsEnabled ? (
          <EmptyState
            title="Poslední aktuality"
            description="Otevřete přehled aktualit pro články ve vaší audience."
            action={
              <Link
                href="/aktuality"
                className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
              >
                Přejít na aktuality
              </Link>
            }
          />
        ) : null}
        {documentsEnabled ? (
          <EmptyState
            title="Rychlé odkazy"
            description="Zatím tu nejsou žádné dokumenty označené jako rychlé odkazy."
            action={
              <Link
                href="/dokumenty"
                className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
              >
                Otevřít dokumenty
              </Link>
            }
          />
        ) : null}
      </div>
    </div>
  );
}
