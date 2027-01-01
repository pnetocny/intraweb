"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/shared/ErrorState";

type ChatbotSettingsPayload = {
  instructions: string;
  defaultInstructions: string;
  maxLength: number;
  isDefault: boolean;
};

export function ChatbotSettingsForm({
  initial,
  corePromptPreview,
}: {
  initial: ChatbotSettingsPayload;
  corePromptPreview: string;
}) {
  const router = useRouter();
  const [instructions, setInstructions] = useState(initial.instructions);
  const [savedInstructions, setSavedInstructions] = useState(initial.instructions);
  const [isDefault, setIsDefault] = useState(initial.isDefault);
  const [pending, setPending] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);

  const normalizedLength = instructions.replace(/\r\n?/g, "\n").trim().length;
  const isOverLimit = normalizedLength > initial.maxLength;
  const isDirty = instructions !== savedInstructions;

  async function submitUpdate(payload: { instructions?: string; resetToDefault?: boolean }) {
    setPending(true);
    setError(null);
    setSavedNotice(null);
    try {
      const response = await fetch("/api/v1/admin/chatbot-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as {
        data?: ChatbotSettingsPayload;
        error?: { message: string; requestId: string };
      };
      if (!response.ok || !body.data) {
        setError({
          message: body.error?.message ?? "Nastavení asistenta se nepodařilo uložit.",
          requestId: body.error?.requestId,
        });
        return;
      }
      setInstructions(body.data.instructions);
      setSavedInstructions(body.data.instructions);
      setIsDefault(body.data.isDefault);
      setSavedNotice(
        payload.resetToDefault
          ? "Výchozí instrukce asistenta byly obnoveny a zaznamenány do auditního logu."
          : "Vlastní instrukce asistenta byly uloženy a zaznamenány do auditního logu.",
      );
      router.refresh();
    } catch {
      setError({ message: "Spojení se serverem selhalo. Zkuste to znovu." });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">
              Vlastní instrukce asistenta (skill)
            </h2>
            <p className="mt-1 text-[length:14px] leading-5 text-[var(--text-muted)]">
              Připojují se v bloku <code>&lt;company_instructions&gt;</code> až za neměnné bezpečnostní jádro promptu.
            </p>
          </div>
          <Badge variant="outline" className="border-[var(--border)] text-[var(--text-muted)]">
            {isDefault ? "Výchozí nastavení" : "Upraveno administrátorem"}
          </Badge>
        </div>

        <div className="mt-4 flex items-start gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-[length:13px] leading-5 text-[var(--text-secondary)]">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" aria-hidden />
          <p>
            Instrukce upravují tón, stručnost a firemní zvyklosti odpovědí.{" "}
            <strong className="font-semibold text-[var(--text-primary)]">Nemohou obejít</strong> oprávnění ABAC,
            lokální PII filtr ani závazný zákaz odpovídat mimo firemní podklady. Každá změna se zapisuje do auditního
            logu.
          </p>
        </div>

        {error ? (
          <div className="mt-4">
            <ErrorState message={error.message} requestId={error.requestId} />
          </div>
        ) : null}

        {savedNotice ? (
          <p
            role="status"
            className="mt-4 rounded-[var(--radius)] border border-[var(--status-success)] bg-[var(--status-success-bg)] px-3.5 py-2.5 text-[length:14px] font-medium text-[var(--status-success)]"
          >
            {savedNotice}
          </p>
        ) : null}

        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!isOverLimit && !pending) {
              void submitUpdate({ instructions });
            }
          }}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label
              htmlFor="chatbot-company-instructions"
              className="text-[length:14px] font-semibold text-[var(--text-primary)]"
            >
              Vlastní instrukce asistenta (skill)
            </label>
            <span
              className={
                isOverLimit
                  ? "text-[length:12px] font-semibold text-[var(--status-danger)]"
                  : "text-[length:12px] text-[var(--text-muted)]"
              }
            >
              {normalizedLength.toLocaleString("cs-CZ")} / {initial.maxLength.toLocaleString("cs-CZ")} znaků
            </span>
          </div>

          <Textarea
            id="chatbot-company-instructions"
            value={instructions}
            onChange={(event) => {
              setInstructions(event.target.value);
              setSavedNotice(null);
            }}
            rows={10}
            maxLength={initial.maxLength + 100}
            aria-invalid={isOverLimit}
            placeholder="Zadejte firemní pokyny pro tón a styl odpovědí…"
          />

          {isOverLimit ? (
            <p className="text-[length:13px] text-[var(--status-danger)]">
              Text překračuje maximální délku {initial.maxLength.toLocaleString("cs-CZ")} znaků.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={pending || (isDefault && !isDirty)}
              onClick={() => void submitUpdate({ resetToDefault: true })}
            >
              <RotateCcw className="size-4" aria-hidden />
              Obnovit výchozí
            </Button>

            <Button type="submit" disabled={pending || isOverLimit || !isDirty}>
              {pending ? "Ukládám…" : "Uložit instrukce"}
            </Button>
          </div>
        </form>
      </section>

      <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5">
        <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">
          Neměnné bezpečnostní jádro (jen pro čtení)
        </h2>
        <p className="mt-1 text-[length:13px] leading-5 text-[var(--text-muted)]">
          Tato část systémového promptu je pevně dána v kódu a vlastní instrukce ji nemohou přepsat.
        </p>
        <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 font-sans text-[length:13px] leading-5 text-[var(--text-secondary)]">
          {corePromptPreview}
        </pre>
      </section>
    </div>
  );
}
