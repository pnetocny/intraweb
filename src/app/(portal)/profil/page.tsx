export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { DevIdentitySwitcher } from "@/components/layout/DevIdentitySwitcher";
import { requirePortalUser } from "@/lib/portal-access";
import { isDevAuthEnabled } from "@/lib/auth-mode";
import { prisma } from "@/lib/db";
import { parseThemePreference } from "@/lib/theme";
import { ProfilePreferences } from "@/features/profile/ProfilePreferences";

export default async function ProfilePage() {
  const user = await requirePortalUser();
  const prefs = await prisma.user.findUnique({
    where: { id: user.id },
    select: { themePreference: true, inAppNotificationsEnabled: true },
  });
  const groups = user.groups.map((group) => `${group.category}: ${group.code}`).join(", ");

  return (
    <div className="max-w-[var(--article-max)]">
      <PageHeader title="Moje údaje" description="Základní údaje přihlášeného uživatele." />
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
          <dd className="text-[length:16px] leading-6 text-[var(--text-primary)]">{user.role}</dd>
        </div>
        <div>
          <dt className="text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">Skupiny</dt>
          <dd className="text-[length:16px] leading-6 text-[var(--text-primary)]">{groups || "Žádné skupiny"}</dd>
        </div>
      </dl>
      <ProfilePreferences
        initialTheme={parseThemePreference(prefs?.themePreference)}
        initialNotifications={prefs?.inAppNotificationsEnabled !== false}
      />
      {isDevAuthEnabled() ? (
        <div className="mt-6">
          <DevIdentitySwitcher currentEmail={user.email} redirectTo="/profil" />
        </div>
      ) : null}
    </div>
  );
}
