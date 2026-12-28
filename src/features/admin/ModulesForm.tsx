"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MODULE_LABELS, type ModuleKey } from "@/lib/module-keys";
import { Switch } from "@/components/ui/switch";
import { ErrorState } from "@/components/shared/ErrorState";

type ModuleRow = {
  moduleKey: ModuleKey;
  enabled: boolean;
  sortOrder: number;
  label: string;
};

export function ModulesForm({ initialModules }: { initialModules: ModuleRow[] }) {
  const router = useRouter();
  const [modules, setModules] = useState(initialModules);
  const [pendingKey, setPendingKey] = useState<ModuleKey | null>(null);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);

  async function toggle(moduleKey: ModuleKey, enabled: boolean) {
    setPendingKey(moduleKey);
    setError(null);
    try {
      const response = await fetch("/api/v1/admin/modules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moduleKey, enabled }),
      });
      const body = (await response.json()) as {
        data?: { moduleKey: ModuleKey; enabled: boolean };
        error?: { message: string; requestId: string };
      };
      if (!response.ok || !body.data) {
        setError({
          message: body.error?.message ?? "Modul se nepodařilo uložit.",
          requestId: body.error?.requestId,
        });
        return;
      }
      setModules((current) =>
        current.map((row) => (row.moduleKey === moduleKey ? { ...row, enabled: body.data!.enabled } : row)),
      );
      router.refresh();
    } catch {
      setError({ message: "Modul se nepodařilo uložit." });
    } finally {
      setPendingKey(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? <ErrorState message={error.message} requestId={error.requestId} /> : null}
      <ul className="divide-y divide-[var(--border)] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)]">
        {modules.map((moduleRow) => (
          <li key={moduleRow.moduleKey} className="flex items-center justify-between gap-4 px-4 py-3">
            <div>
              <p className="text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">
                {moduleRow.label || MODULE_LABELS[moduleRow.moduleKey]}
              </p>
              <p className="text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">{moduleRow.moduleKey}</p>
            </div>
            <Switch
              checked={moduleRow.enabled}
              disabled={pendingKey === moduleRow.moduleKey}
              onCheckedChange={(checked) => {
                void toggle(moduleRow.moduleKey, checked === true);
              }}
              aria-label={`${moduleRow.enabled ? "Vypnout" : "Zapnout"} modul ${moduleRow.label}`}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
