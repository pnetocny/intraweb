"use client";

import { Button } from "@/components/ui/button";

export function ErrorState({
  title = "Obsah se nepodařilo načíst",
  message,
  requestId,
  onRetry,
}: {
  title?: string;
  message: string;
  requestId?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-danger-bg)] px-6 py-8"
      role="alert"
    >
      <h2 className="text-[length:18px] font-semibold leading-[26px] text-[var(--status-danger)]">{title}</h2>
      <p className="mt-2 text-[length:14px] leading-5 text-[var(--text-primary)]">{message}</p>
      {requestId ? (
        <p className="mt-2 text-[length:12px] font-medium leading-4 text-[var(--text-muted)]">
          Identifikátor požadavku: {requestId}
        </p>
      ) : null}
      {onRetry ? (
        <div className="mt-4">
          <Button type="button" onClick={onRetry}>
            Zkusit znovu
          </Button>
        </div>
      ) : null}
    </div>
  );
}
