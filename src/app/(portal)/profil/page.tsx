export const instant = false;

import Link from "next/link";
import { Settings } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { DevIdentitySwitcher } from "@/components/layout/DevIdentitySwitcher";
import { requirePortalUser } from "@/lib/portal-access";
import { isDevAuthEnabled } from "@/lib/auth-mode";

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrátor",
  EDITOR: "Editor",
  USER: "Zaměstnanec",
};

export default async function ProfilePage() {
  const user = await requirePortalUser();
  const groups = user.groups.map((group) => `${group.category}: ${group.code}`).join(", ");

  return (
    <div className="max-w-[var(--article-max)]">
      <PageHeader
        title="Moje údaje"
        description="Základní údaje přihlášeného uživatele."
        actions={
          <Link href="/nastaveni-uctu" className={buttonVariants({ variant: "outline" })}>
            <Settings className="mr-1.5 size-4" aria-hidden />
            Nastavení účtu
          </Link>
        }
      />
      <dl className="grid gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div>
          <dt className="text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">Jméno</dt>
          <dd className="text-[length:16px] leading-6 text-[var(--text-primary)]">{user.name}</dd>
        </div>
        <div>
          <dt className="text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">E-mail</dt>
          <dd className="text-[length:16px] leading-6 text-[var(--text-primary)]">{user.email}</dd>
        </div>
        <div>
          <dt className="text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">Role</dt>
          <dd className="text-[length:16px] leading-6 text-[var(--text-primary)]">
            {ROLE_LABELS[user.role] ?? user.role}
          </dd>
        </div>
        <div>
          <dt className="text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">Skupiny</dt>
          <dd className="text-[length:16px] leading-6 text-[var(--text-primary)]">{groups || "Žádné skupiny"}</dd>
        </div>
      </dl>

      <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div>
          <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">
            Vzhled, nástěnka a notifikace
          </h2>
          <p className="mt-0.5 text-[length:14px] text-[var(--text-muted)]">
            Přepnutí světlého či tmavého motivu, widgety na domovské stránce i upozornění spravujete na jednom místě v Nastavení.
          </p>
        </div>
        <Link href="/nastaveni-uctu" className={buttonVariants({ variant: "default" })}>
          Otevřít Nastavení
        </Link>
      </section>

      {isDevAuthEnabled() ? (
        <div className="mt-6">
          <DevIdentitySwitcher currentEmail={user.email} redirectTo="/profil" />
        </div>
      ) : null}
    </div>
  );
}
