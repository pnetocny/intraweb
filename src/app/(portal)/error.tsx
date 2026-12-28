"use client";

import { ErrorState } from "@/components/shared/ErrorState";

export default function PortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      message={error.message || "Na stránce došlo k chybě."}
      requestId={error.digest}
      onRetry={reset}
    />
  );
}
