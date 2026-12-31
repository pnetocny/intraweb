import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { hasEditorPermission } from "@/lib/permissions";
import { toCsv } from "@/lib/csv";
import type { CurrentUser } from "@/lib/current-user";
import type { GroupCategory, Prisma } from "@/generated/prisma/client";

export const MAX_CREDIT_ADJUSTMENT_ABS = 1_000_000;
export const MAX_CREDIT_REASON_LENGTH = 300;

export type CreditBalanceGroup = {
  category: GroupCategory;
  code: string;
  name: string;
};

export type CreditBalanceRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  balance: number;
  groups: CreditBalanceGroup[];
};

export type CreditLedgerEntryRow = {
  id: string;
  delta: number;
  reason: string;
  orderId: string | null;
  orderStatus: string | null;
  importBatchId: string | null;
  createdAt: string;
  createdBy: {
    id: string;
    name: string;
    email: string;
  };
};

export type UserCreditHistoryResult = {
  user: CreditBalanceRow;
  entries: CreditLedgerEntryRow[];
};

export function canManageMerchCredits(user: CurrentUser): boolean {
  return user.role === "ADMIN" || hasEditorPermission(user, "merch", "canManage");
}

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

export async function listCreditBalances(options?: {
  includeInactive?: boolean;
}): Promise<CreditBalanceRow[]> {
  const users = await prisma.user.findMany({
    where: options?.includeInactive ? {} : { isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      groups: {
        select: {
          group: {
            select: {
              category: true,
              code: true,
              name: true,
              isActive: true,
            },
          },
        },
      },
    },
  });
  const sums = await prisma.merchCreditLedger.groupBy({
    by: ["userId"],
    _sum: { delta: true },
  });
  const byUser = new Map(sums.map((row) => [row.userId, row._sum.delta ?? 0]));
  return users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    balance: byUser.get(user.id) ?? 0,
    groups: user.groups
      .filter((item) => item.group.isActive)
      .map((item) => ({
        category: item.group.category,
        code: item.group.code,
        name: item.group.name,
      })),
  }));
}

export async function getUserCreditHistory(userId: string): Promise<UserCreditHistoryResult | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      groups: {
        select: {
          group: {
            select: {
              category: true,
              code: true,
              name: true,
              isActive: true,
            },
          },
        },
      },
    },
  });
  if (!user) {
    return null;
  }

  const [balance, ledgerRows] = await Promise.all([
    getCreditBalance(user.id),
    prisma.merchCreditLedger.findMany({
      where: { userId: user.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 250,
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        order: { select: { id: true, status: true } },
      },
    }),
  ]);

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      balance,
      groups: user.groups
        .filter((item) => item.group.isActive)
        .map((item) => ({
          category: item.group.category,
          code: item.group.code,
          name: item.group.name,
        })),
    },
    entries: ledgerRows.map((entry) => ({
      id: entry.id,
      delta: entry.delta,
      reason: entry.reason,
      orderId: entry.orderId,
      orderStatus: entry.order?.status ?? null,
      importBatchId: entry.importBatchId,
      createdAt: entry.createdAt.toISOString(),
      createdBy: entry.createdBy,
    })),
  };
}

export function buildCreditBalancesCsv(rows: CreditBalanceRow[]): string {
  const headers = [
    "Zaměstnanec",
    "E-mail",
    "Stav účtu",
    "Divize",
    "Pobočka",
    "Pozice / Role",
    "Zůstatek kreditů",
  ];
  const body = rows.map((row) => {
    const divisions = row.groups
      .filter((group) => group.category === "division")
      .map((group) => group.name)
      .join(", ");
    const locations = row.groups
      .filter((group) => group.category === "location")
      .map((group) => group.name)
      .join(", ");
    const positions = row.groups
      .filter((group) => group.category === "position")
      .map((group) => group.name)
      .join(", ");
    return [
      row.name,
      row.email,
      row.isActive ? "Aktivní" : "Neaktivní",
      divisions,
      locations,
      positions,
      String(row.balance),
    ];
  });
  return toCsv(headers, body);
}

export async function adjustCredits(input: {
  actor: CurrentUser;
  userId: string;
  delta: number;
  reason: string;
  allowNegativeBalance?: boolean;
}): Promise<
  | { ok: true; balance: number }
  | { ok: false; issue: "forbidden" | "invalid_delta" | "reason_required" | "reason_too_long" | "not_found" | "inactive_user" }
  | { ok: false; issue: "negative_balance"; currentBalance: number; nextBalance: number }
> {
  if (!canManageMerchCredits(input.actor)) {
    return { ok: false, issue: "forbidden" };
  }
  if (
    !Number.isInteger(input.delta) ||
    input.delta === 0 ||
    Math.abs(input.delta) > MAX_CREDIT_ADJUSTMENT_ABS
  ) {
    return { ok: false, issue: "invalid_delta" };
  }
  const reason = input.reason.trim();
  if (!reason) {
    return { ok: false, issue: "reason_required" };
  }
  if (reason.length > MAX_CREDIT_REASON_LENGTH) {
    return { ok: false, issue: "reason_too_long" };
  }
  const target = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { id: true, isActive: true },
  });
  if (!target) {
    return { ok: false, issue: "not_found" };
  }
  if (!target.isActive) {
    return { ok: false, issue: "inactive_user" };
  }

  const allowNegativeBalance = Boolean(input.allowNegativeBalance);

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${target.id}::uuid FOR UPDATE`;
    const currentBalance = await getCreditBalance(target.id, tx);
    const nextBalance = currentBalance + input.delta;
    if (!allowNegativeBalance && nextBalance < 0) {
      return {
        ok: false as const,
        issue: "negative_balance" as const,
        currentBalance,
        nextBalance,
      };
    }
    await tx.merchCreditLedger.create({
      data: {
        userId: target.id,
        delta: input.delta,
        reason,
        createdById: input.actor.id,
      },
    });
    return { ok: true as const, balance: nextBalance };
  });

  if (!txResult.ok) {
    return txResult;
  }

  await writeAuditLog({
    actorId: input.actor.id,
    action: "MERCH_CREDIT_ADJUST",
    entityType: "MerchCreditLedger",
    entityId: target.id,
    payload: {
      userId: target.id,
      delta: input.delta,
      reason,
      balance: txResult.balance,
      allowNegativeBalance,
    },
  });

  return { ok: true, balance: txResult.balance };
}
