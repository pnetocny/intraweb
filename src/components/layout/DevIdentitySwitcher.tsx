"use client";

import { useEffect, useState } from "react";
import { switchDevIdentityAction } from "@/features/auth/auth-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type DevIdentityOption = {
  key: string;
  email: string;
  name: string;
  role: string;
};

export function DevIdentitySwitcher({
  currentEmail,
  redirectTo,
}: {
  currentEmail: string;
  redirectTo: string;
}) {
  const [identities, setIdentities] = useState<DevIdentityOption[]>([]);

  useEffect(() => {
    let active = true;
    void fetch("/api/v1/auth/dev/identities", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          return;
        }
        const payload = (await response.json()) as { data?: DevIdentityOption[] };
        if (active && Array.isArray(payload.data)) {
          setIdentities(payload.data);
        }
      })
      .catch(() => {
        // V ne-DEV prostředí endpoint vrací 404 a přepínač se nenačte.
      });
    return () => {
      active = false;
    };
  }, []);

  if (identities.length === 0) {
    return null;
  }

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
        {identities.map((identity) => {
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
