import { prisma } from "@/lib/db";
import { sanitizeIntegrationText } from "@/lib/adapters/sanitize";

export type IntegrationAdapterKey = "giriton" | "calendar" | "slack" | "adfs";

export async function recordIntegrationSuccess(adapterKey: IntegrationAdapterKey, cursor?: string | null): Promise<void> {
  try {
    await prisma.integrationSyncState.upsert({
      where: { adapterKey },
      update: {
        lastSuccessAt: new Date(),
        lastError: null,
        cursor: cursor ?? undefined,
      },
      create: {
        adapterKey,
        lastSuccessAt: new Date(),
        lastError: null,
        cursor: cursor ?? null,
      },
    });
  } catch {
    // Stav synchronizace nesmí shodit volající stránku ani publikaci.
  }
}

export async function recordIntegrationError(adapterKey: IntegrationAdapterKey, error: unknown): Promise<void> {
  const lastError = sanitizeIntegrationText(
    error instanceof Error ? error.message : typeof error === "string" ? error : "Neznámá chyba integrace.",
  );
  try {
    await prisma.integrationSyncState.upsert({
      where: { adapterKey },
      update: { lastError },
      create: { adapterKey, lastError },
    });
  } catch {
    // Stav synchronizace nesmí shodit volající stránku ani publikaci.
  }
}

export async function readIntegrationState(adapterKey: IntegrationAdapterKey) {
  try {
    return await prisma.integrationSyncState.findUnique({ where: { adapterKey } });
  } catch {
    return null;
  }
}
