export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { Badge } from "@/components/ui/badge";
import { requireSettingsAdmin } from "@/lib/portal-access";
import { prisma } from "@/lib/db";
import { formatPragueDateTimeMinutes } from "@/lib/prague-time";
import { sanitizeIntegrationText } from "@/lib/adapters/sanitize";
import { getAuthMode } from "@/lib/auth-mode";
import { getGiritonMode } from "@/lib/adapters/giriton";
import { getCalendarMode } from "@/lib/adapters/calendar";
import { getSlackMode } from "@/lib/adapters/slack";
import { getGeminiMode } from "@/lib/adapters/gemini";
import { Plug } from "lucide-react";

type IntegrationCardItem = {
  key: string;
  label: string;
  description: string;
  modeLabel: string;
  modeTone: "live" | "mock" | "error";
  lastSuccessAt: Date | null;
  lastError: string | null;
  trackedInSyncState: boolean;
};

function readModeSafe(reader: () => string): { label: string; tone: "live" | "mock" | "error" } {
  try {
    const mode = reader();
    const upper = mode.toUpperCase();
    if (upper === "MOCK" || upper === "DEV") {
      return { label: mode === "DEV" ? "DEV (vývoj)" : "mock", tone: "mock" };
    }
    return { label: mode, tone: "live" };
  } catch (error) {
    return {
      label: sanitizeIntegrationText(error instanceof Error ? error.message : "Neplatná konfigurace"),
      tone: "error",
    };
  }
}

export default async function IntegrationsSettingsPage() {
  await requireSettingsAdmin();

  const rows = await prisma.integrationSyncState.findMany({
    orderBy: { adapterKey: "asc" },
  });
  const byKey = new Map(rows.map((row) => [row.adapterKey, row]));

  const adfsMode = readModeSafe(() => getAuthMode());
  const giritonMode = readModeSafe(() => getGiritonMode());
  const calendarMode = readModeSafe(() => getCalendarMode());
  const slackMode = readModeSafe(() => getSlackMode());
  const geminiMode = readModeSafe(() => getGeminiMode());

  const items: IntegrationCardItem[] = [
    {
      key: "adfs",
      label: "ADFS (SSO přihlášení)",
      description: "Přihlášení zaměstnanců a synchronizace bezpečnostních skupin.",
      modeLabel: adfsMode.label,
      modeTone: adfsMode.tone,
      lastSuccessAt: byKey.get("adfs")?.lastSuccessAt ?? null,
      lastError: byKey.get("adfs")?.lastError ? sanitizeIntegrationText(byKey.get("adfs")!.lastError!) : null,
      trackedInSyncState: true,
    },
    {
      key: "giriton",
      label: "Giriton (Docházka)",
      description: "Denní a měsíční stav docházky zaměstnanců a týmový přehled.",
      modeLabel: giritonMode.label,
      modeTone: giritonMode.tone,
      lastSuccessAt: byKey.get("giriton")?.lastSuccessAt ?? null,
      lastError: byKey.get("giriton")?.lastError ? sanitizeIntegrationText(byKey.get("giriton")!.lastError!) : null,
      trackedInSyncState: true,
    },
    {
      key: "calendar",
      label: "Kalendář (ICS / Google Calendar)",
      description: "Firemní události a přehled nadcházejících termínů.",
      modeLabel: calendarMode.label,
      modeTone: calendarMode.tone,
      lastSuccessAt: byKey.get("calendar")?.lastSuccessAt ?? null,
      lastError: byKey.get("calendar")?.lastError ? sanitizeIntegrationText(byKey.get("calendar")!.lastError!) : null,
      trackedInSyncState: true,
    },
    {
      key: "slack",
      label: "Slack (Notifikace)",
      description: "Oznámení povinných aktualit, objednávek merche a odpovědí formulářů.",
      modeLabel: slackMode.label,
      modeTone: slackMode.tone,
      lastSuccessAt: byKey.get("slack")?.lastSuccessAt ?? null,
      lastError: byKey.get("slack")?.lastError ? sanitizeIntegrationText(byKey.get("slack")!.lastError!) : null,
      trackedInSyncState: true,
    },
    {
      key: "gemini",
      label: "Gemini API (AI Chatbot & RAG)",
      description: "Vektorové embeddingy a odpovědi asistenta nad oprávněným obsahem.",
      modeLabel: geminiMode.label,
      modeTone: geminiMode.tone,
      lastSuccessAt: null,
      lastError: geminiMode.tone === "error" ? geminiMode.label : null,
      trackedInSyncState: false,
    },
  ];

  const hasAnySyncRecord = rows.length > 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Integrace"
        description="Přehled aktivních režimů a posledního stavu synchronizace externích služeb (pouze pro čtení)."
      />

      {!hasAnySyncRecord ? (
        <EmptyState
          icon={Plug}
          title="Zatím bez záznamů synchronizace"
          description="Tabulka IntegrationSyncState zatím neobsahuje žádný zaznamenaný běh externí integrace. Níže vidíte aktuálně nakonfigurované režimy."
        />
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {items.map((item) => {
          const hasError = Boolean(item.lastError) || item.modeTone === "error";
          const statusLabel = hasError
            ? "Chyba"
            : item.lastSuccessAt
              ? "V pořádku"
              : item.trackedInSyncState
                ? "Zatím bez běhu"
                : "Nakonfigurováno";

          return (
            <section
              key={item.key}
              className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-5"
            >
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[length:16px] font-semibold text-[var(--text-primary)]">{item.label}</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant="outline"
                      className={
                        item.modeTone === "live"
                          ? "border-[var(--brand-primary)] text-[var(--brand-primary)]"
                          : item.modeTone === "mock"
                            ? "border-[var(--status-warning)] text-[var(--status-warning)]"
                            : "border-[var(--status-danger)] text-[var(--status-danger)]"
                      }
                    >
                      Režim: {item.modeTone === "error" ? "chyba" : item.modeLabel}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={
                        hasError
                          ? "border-[var(--status-danger)] text-[var(--status-danger)]"
                          : item.lastSuccessAt
                            ? "border-[var(--status-success)] text-[var(--status-success)]"
                            : "border-[var(--border)] text-[var(--text-muted)]"
                      }
                    >
                      {statusLabel}
                    </Badge>
                  </div>
                </div>
                <p className="text-[length:14px] text-[var(--text-muted)]">{item.description}</p>
              </div>
              <div className="flex flex-col gap-2 text-[length:14px]">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-[var(--border)] pt-3">
                  <span className="text-[var(--text-muted)]">Poslední úspěch (Europe/Prague)</span>
                  <span className="font-medium text-[var(--text-primary)]">
                    {item.lastSuccessAt ? formatPragueDateTimeMinutes(item.lastSuccessAt) : "Dosud nezaznamenáno"}
                  </span>
                </div>
                <div className="flex flex-col gap-1 border-t border-[var(--border)] pt-3">
                  <span className="text-[var(--text-muted)]">Poslední hláška chyby</span>
                  {item.lastError ? (
                    <p className="rounded-[var(--radius)] border border-[var(--status-danger)] bg-[var(--surface-muted)] px-3 py-2 text-[length:13px] text-[var(--status-danger)]">
                      {item.lastError}
                    </p>
                  ) : (
                    <p className="text-[length:13px] text-[var(--text-muted)]">Bez hlášené chyby.</p>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
