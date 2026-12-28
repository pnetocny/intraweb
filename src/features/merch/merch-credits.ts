import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import type { CurrentUser } from "@/lib/current-user";
import type { Prisma } from "@/generated/prisma/client";

export async function getCreditBalance(
  userId: string,
  client: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<number> {
  const aggregate = await client.merchCreditLedger.aggregate({
    where: { userId },
    _sum: { delta: true },
  });
  return aggregate._sum.delta ?? 0;
}

export async function listCreditBalances() {
  const users = await prisma.user.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, role: true },
  });
  const sums = await prisma.merchCreditLedger.groupBy({
    by: ["userId"],
    _sum: { delta: true },
  });
  const byUser = new Map(sums.map((row) => [row.userId, row._sum.delta ?? 0]));
  return users.map((user) => ({
    ...user,
    balance: byUser.get(user.id) ?? 0,
  }));
}

export async function adjustCredits(input: {
  actor: CurrentUser;
  userId: string;
  delta: number;
  reason: string;
}): Promise<{ ok: true; balance: number } | { ok: false; issue: string }> {
  if (input.actor.role !== "ADMIN") {
    return { ok: false, issue: "forbidden" };
  }
  if (!Number.isInteger(input.delta) || input.delta === 0) {
    return { ok: false, issue: "invalid_delta" };
  }
  const reason = input.reason.trim();
  if (!reason) {
    return { ok: false, issue: "reason_required" };
  }
  const target = await prisma.user.findFirst({
    where: { id: input.userId, isActive: true },
    select: { id: true },
  });
  if (!target) {
    return { ok: false, issue: "not_found" };
  }

  const balance = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${target.id}::uuid FOR UPDATE`;
    await tx.merchCreditLedger.create({
      data: {
        userId: target.id,
        delta: input.delta,
        reason,
        createdById: input.actor.id,
      },
    });
    return getCreditBalance(target.id, tx);
  });

  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_CREDIT_ADJUST",
    entityType: "MerchCreditLedger",
    entityId: target.id,
    payload: { userId: target.id, delta: input.delta, reason, balance },
  });

  return { ok: true, balance };
}
