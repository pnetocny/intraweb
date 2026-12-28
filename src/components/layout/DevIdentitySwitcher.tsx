"use client";

import { DEV_IDENTITIES } from "@/lib/dev-identities";
import { switchDevIdentityAction } from "@/features/auth/auth-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function DevIdentitySwitcher({
  currentEmail,
  redirectTo,
}: {
  currentEmail: string;
  redirectTo: string;
}) {
  return (
    <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-warning-bg)] p-3">
      <div className="mb-2 flex items-center gap-2">
        <Badge variant="outline" className="border-[var(--status-warning)] text-[var(--status-warning)]">
          DEV režim
        </Badge>
        <p className="text-[length:12px] font-medium leading-4 text-[var(--status-warning)]">
          Přepínač testovacích identit
        </p>
      </div>
      <div className="grid grid-cols-5 gap-1">
        {DEV_IDENTITIES.map((identity) => {
          const active = identity.email === currentEmail;
          return (
            <form
              key={identity.key}
              action={async () => {
                await switchDevIdentityAction(identity.key, redirectTo);
              }}
            >
              <Button
                type="submit"
                size="sm"
                variant={active ? "default" : "outline"}
                className="w-full"
                aria-pressed={active}
                aria-label={`Přepnout na identitu ${identity.key}`}
              >
                {identity.key}
              </Button>
            </form>
          );
        })}
      </div>
    </div>
  );
}
