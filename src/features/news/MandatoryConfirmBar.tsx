"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function MandatoryConfirmBar({ articleId }: { articleId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/articles/${articleId}/read-receipt`, { method: "POST" });
      const body = (await response.json()) as { error?: { message: string } };
      if (!response.ok) {
        setError(body.error?.message ?? "Potvrzení se nepodařilo uložit.");
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="mb-4 rounded-[var(--radius)] border border-[var(--status-warning)] bg-[var(--status-warning-bg)] p-4"
      role="status"
    >
      <p className="text-[length:14px] font-semibold leading-5 text-[var(--text-primary)]">
        Tato aktualita je povinná k přečtení. Po přečtení potvrďte, že jste se s ní seznámili.
      </p>
      {error ? <p className="mt-2 text-[length:14px] text-[var(--status-danger)]">{error}</p> : null}
      <div className="mt-3">
        <Button type="button" onClick={() => void confirm()} disabled={pending}>
          {pending ? "Ukládám…" : "Potvrzuji přečtení"}
        </Button>
      </div>
    </div>
  );
}
