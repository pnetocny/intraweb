import type { PrismaClient } from "@/generated/prisma/client";

export function assertDemoSeedAllowed(env: Record<string, string | undefined> = process.env): void {
  const authMode = (env.AUTH_MODE ?? "").trim().toUpperCase();
  const nodeEnv = (env.NODE_ENV ?? "").trim().toLowerCase();
  if (nodeEnv === "production") {
    throw new Error(
      "Vývojový seed s identitami T1–T5 nelze spustit při NODE_ENV=production (ani s AUTH_MODE=DEV). V produkci použijte: npx tsx prisma/seed.prod.ts",
    );
  }
  if (authMode === "ADFS") {
    throw new Error(
      "Vývojový seed s identitami T1–T5 nelze spustit při AUTH_MODE=ADFS. V produkci použijte: npx tsx prisma/seed.prod.ts",
    );
  }
}

export function parseBootstrapAdminEmail(env: Record<string, string | undefined> = process.env): string | null {
  const raw = (env.BOOTSTRAP_ADMIN_EMAIL ?? "").trim().toLowerCase();
  if (!raw) {
    return null;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
    throw new Error("BOOTSTRAP_ADMIN_EMAIL nemá platný formát e-mailové adresy.");
  }
  return raw;
}

export async function bootstrapAdminFromEnv(
  prisma: PrismaClient,
  env: Record<string, string | undefined> = process.env,
): Promise<{ action: "skipped" | "created" | "promoted" | "unchanged"; email?: string; userId?: string }> {
  const email = parseBootstrapAdminEmail(env);
  if (!email) {
    return { action: "skipped" };
  }
  const configuredName = (env.BOOTSTRAP_ADMIN_NAME ?? "").trim();
  const existing = await prisma.user.findUnique({
    where: { email },
  });

  if (!existing) {
    const created = await prisma.user.create({
      data: {
        email,
        name: configuredName || "Správce intranetu",
        role: "ADMIN",
        isActive: true,
        adObjectId: null,
      },
    });
    await prisma.auditLog.create({
      data: {
        actorId: null,
        action: "ADMIN_BOOTSTRAP",
        entityType: "User",
        entityId: created.id,
        payload: { email, mode: "created", adObjectIdPaired: false },
      },
    });
    return { action: "created", email, userId: created.id };
  }

  if (existing.role === "ADMIN" && existing.isActive) {
    return { action: "unchanged", email, userId: existing.id };
  }

  const updated = await prisma.user.update({
    where: { id: existing.id },
    data: {
      role: "ADMIN",
      isActive: true,
    },
  });
  await prisma.auditLog.create({
    data: {
      actorId: null,
      action: "ADMIN_BOOTSTRAP",
      entityType: "User",
      entityId: updated.id,
      payload: { email, mode: "promoted", adObjectIdPaired: Boolean(updated.adObjectId) },
    },
  });
  return { action: "promoted", email, userId: updated.id };
}
