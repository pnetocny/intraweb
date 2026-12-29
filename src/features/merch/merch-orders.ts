import { prisma } from "@/lib/db";
import { hasEditorPermission, validateMerchPayrollConsent } from "@/lib/permissions";

import { isModuleEnabled } from "@/lib/modules";
import { notifyMerchOrderSafe } from "@/lib/adapters/slack";
import type { CurrentUser } from "@/lib/current-user";
import { canReaderAccessMerchProduct } from "@/features/merch/merch-catalog";
import { getCreditBalance } from "@/features/merch/merch-credits";
import {
  computeMerchCheckout,
  MERCH_CONSENT_TEXT_VERSION,
  type MerchCheckoutQuote,
} from "@/features/merch/merch-pricing";
import { getMerchCreditToCzkRate } from "@/features/merch/merch-settings";
import { isUuid } from "@/lib/uuid";

export type MerchOrderLineInput = {
  variantId: string;
  quantity: number;
};

export type PlaceMerchOrderInput = {
  actor: CurrentUser;
  orderUserId?: string;
  items: MerchOrderLineInput[];
  payrollDeductionConsent: boolean;
  expectedCreditsSpent: number;
  expectedCashTopUpCzk: number;
};

export type MerchOrderFailure = {
  ok: false;
  code: "NOT_FOUND" | "VALIDATION_ERROR" | "CONFLICT" | "OUT_OF_STOCK" | "FORBIDDEN" | "MODULE_DISABLED";
  message?: string;
  details?: Array<{ field: string; issue: string }>;
  quote?: MerchCheckoutQuote;
};

function quoteDetails(quote: MerchCheckoutQuote): Array<{ field: string; issue: string }> {
  return [
    { field: "totalCredits", issue: String(quote.totalCredits) },
    { field: "availableCredits", issue: String(quote.availableCredits) },
    { field: "creditsSpent", issue: String(quote.creditsSpent) },
    { field: "cashTopUpCzk", issue: String(quote.cashTopUpCzk) },
    { field: "creditToCzkRate", issue: String(quote.creditToCzkRate) },
  ];
}

function normalizeItems(items: MerchOrderLineInput[]): MerchOrderLineInput[] | null {
  if (!Array.isArray(items) || items.length === 0) {
    return null;
  }
  const merged = new Map<string, number>();
  for (const item of items) {
    if (!item || typeof item.variantId !== "string" || !isUuid(item.variantId)) {
      return null;
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      return null;
    }
    merged.set(item.variantId, (merged.get(item.variantId) ?? 0) + item.quantity);
  }
  return [...merged.entries()].map(([variantId, quantity]) => ({ variantId, quantity }));
}

async function loadOrderableVariants(user: CurrentUser, items: MerchOrderLineInput[]) {
  const variants = await prisma.merchProductVariant.findMany({
    where: { id: { in: items.map((item) => item.variantId) } },
    include: { product: true },
  });
  if (variants.length !== items.length) {
    return { ok: false as const, code: "NOT_FOUND" as const };
  }
  for (const variant of variants) {
    if (!variant.isActive || variant.product.status !== "ACTIVE" || variant.product.deletedAt) {
      return { ok: false as const, code: "NOT_FOUND" as const };
    }
    const allowed = await canReaderAccessMerchProduct(user, variant.productId);
    if (!allowed) {
      return { ok: false as const, code: "NOT_FOUND" as const };
    }
  }
  return { ok: true as const, variants };
}

export async function previewMerchOrder(input: {
  actor: CurrentUser;
  items: MerchOrderLineInput[];
}): Promise<{ ok: true; quote: MerchCheckoutQuote } | MerchOrderFailure> {
  if (!(await isModuleEnabled("merch"))) {
    return { ok: false, code: "MODULE_DISABLED" };
  }
  const items = normalizeItems(input.items);
  if (!items) {
    return { ok: false, code: "VALIDATION_ERROR", details: [{ field: "items", issue: "invalid" }] };
  }
  const loaded = await loadOrderableVariants(input.actor, items);
  if (!loaded.ok) {
    return loaded;
  }
  const rate = await getMerchCreditToCzkRate();
  const availableCredits = await getCreditBalance(input.actor.id);
  const quote = computeMerchCheckout({
    items: items.map((item) => {
      const variant = loaded.variants.find((row) => row.id === item.variantId);
      return { quantity: item.quantity, creditPrice: variant?.product.creditPrice ?? 0 };
    }),
    availableCredits,
    creditToCzkRate: rate,
  });
  return { ok: true, quote };
}

export async function placeMerchOrder(
  input: PlaceMerchOrderInput,
): Promise<{ ok: true; orderId: string; quote: MerchCheckoutQuote } | MerchOrderFailure> {
  if (!(await isModuleEnabled("merch"))) {
    return { ok: false, code: "MODULE_DISABLED" };
  }

  const orderUserId = input.orderUserId ?? input.actor.id;
  if (orderUserId !== input.actor.id) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      details: [{ field: "payrollDeductionConsent", issue: "consent_on_behalf_forbidden" }],
    };
  }

  const items = normalizeItems(input.items);
  if (!items) {
    return { ok: false, code: "VALIDATION_ERROR", details: [{ field: "items", issue: "invalid" }] };
  }
  if (!Number.isInteger(input.expectedCreditsSpent) || !Number.isInteger(input.expectedCashTopUpCzk)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      details: [{ field: "expectedCreditsSpent", issue: "required" }],
    };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.actor.id}::uuid FOR UPDATE`;

      const variants = await tx.merchProductVariant.findMany({
        where: { id: { in: items.map((item) => item.variantId) } },
        include: { product: true },
      });
      if (variants.length !== items.length) {
        return { ok: false as const, code: "NOT_FOUND" as const };
      }

      for (const variant of variants) {
        if (!variant.isActive || variant.product.status !== "ACTIVE" || variant.product.deletedAt) {
          return { ok: false as const, code: "NOT_FOUND" as const };
        }
        const allowed = await canReaderAccessMerchProduct(input.actor, variant.productId);
        if (!allowed) {
          return { ok: false as const, code: "NOT_FOUND" as const };
        }
      }

      const rate = await getMerchCreditToCzkRate();
      const availableCredits = await getCreditBalance(input.actor.id, tx);
      const quote = computeMerchCheckout({
        items: items.map((item) => {
          const variant = variants.find((row) => row.id === item.variantId);
          return { quantity: item.quantity, creditPrice: variant?.product.creditPrice ?? 0 };
        }),
        availableCredits,
        creditToCzkRate: rate,
      });

      if (
        quote.creditsSpent !== input.expectedCreditsSpent ||
        quote.cashTopUpCzk !== input.expectedCashTopUpCzk
      ) {
        return {
          ok: false as const,
          code: "CONFLICT" as const,
          message: "Částka se změnila. Zkontrolujte aktuální rozpis a potvrďte objednávku znovu.",
          details: quoteDetails(quote),
          quote,
        };
      }

      const consent = validateMerchPayrollConsent({
        actorUserId: input.actor.id,
        orderUserId: input.actor.id,
        cashTopUpCzk: quote.cashTopUpCzk,
        payrollDeductionConsent: input.payrollDeductionConsent,
      });
      if (!consent.ok) {
        return {
          ok: false as const,
          code: "VALIDATION_ERROR" as const,
          details: [{ field: "payrollDeductionConsent", issue: consent.issue ?? "payroll_consent_required" }],
        };
      }

      for (const item of items) {
        const updated = await tx.$executeRaw`
          UPDATE "MerchProductVariant"
          SET stock = stock - ${item.quantity}, "updatedAt" = NOW()
          WHERE id = ${item.variantId}::uuid
            AND stock >= ${item.quantity}
            AND "isActive" = true
        `;
        if (updated !== 1) {
          return { ok: false as const, code: "OUT_OF_STOCK" as const };
        }
      }

      const now = new Date();
      const order = await tx.merchOrder.create({
        data: {
          userId: input.actor.id,
          status: "CONFIRMED",
          creditsSpent: quote.creditsSpent,
          cashTopUpCzk: quote.cashTopUpCzk,
          creditToCzkRateSnapshot: quote.creditToCzkRate,
          payrollDeductionConsent: quote.cashTopUpCzk > 0 ? true : input.payrollDeductionConsent === true,
          payrollDeductionConsentAt: quote.cashTopUpCzk > 0 ? now : null,
          payrollDeductionConsentTextVersion: quote.cashTopUpCzk > 0 ? MERCH_CONSENT_TEXT_VERSION : null,
          items: {
            create: items.map((item) => {
              const variant = variants.find((row) => row.id === item.variantId);
              if (!variant) {
                throw new Error("Varianta zmizela během transakce.");
              }
              return {
                productId: variant.productId,
                variantId: variant.id,
                quantity: item.quantity,
                selectedSize: variant.size,
                selectedColor: variant.color,
                skuSnapshot: variant.sku,
                unitCreditPrice: variant.product.creditPrice,
              };
            }),
          },
        },
        include: { items: { include: { product: true } } },
      });

      if (quote.creditsSpent > 0) {
        await tx.merchCreditLedger.create({
          data: {
            userId: input.actor.id,
            delta: -quote.creditsSpent,
            reason: "MERCH_ORDER",
            orderId: order.id,
            createdById: input.actor.id,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: input.actor.id,
          action: "MERCH_ORDER_CREATE",
          entityType: "MerchOrder",
          entityId: order.id,
          payload: {
            creditsSpent: quote.creditsSpent,
            cashTopUpCzk: quote.cashTopUpCzk,
            creditToCzkRateSnapshot: quote.creditToCzkRate,
            items: items,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: input.actor.id,
          type: "MERCH_ORDER",
          title: "Objednávka merche byla potvrzena",
          body: `Objednávka ${order.id} je ve stavu Potvrzeno.`,
          href: "/merch/moje-objednavky",
        },
      });

      return { ok: true as const, order, quote };
    });

    if (!result.ok) {
      return result;
    }

    const itemSummary = result.order.items
      .map((item) => {
        const variant = [item.selectedColor, item.selectedSize].filter(Boolean).join(" / ");
        return `${item.product.name}${variant ? ` (${variant})` : ""} × ${item.quantity}`;
      })
      .join(", ");

    void notifyMerchOrderSafe(
      {
        orderId: result.order.id,
        userDisplayName: input.actor.name,
        itemSummary,
      },
      input.actor.id,
    );

    return { ok: true, orderId: result.order.id, quote: result.quote };
  } catch (error) {
    if (error instanceof Error && error.message.includes("Kurz kreditů")) {
      return { ok: false, code: "VALIDATION_ERROR", details: [{ field: "creditToCzkRate", issue: "invalid" }] };
    }
    throw error;
  }
}

export async function listOwnMerchOrders(user: CurrentUser) {
  return prisma.merchOrder.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: {
      items: { include: { product: true, variant: true } },
    },
  });
}

export async function listManagedMerchOrders() {
  return prisma.merchOrder.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { id: true, name: true, email: true } },
      items: { include: { product: true, variant: true } },
    },
  });
}

export function canManageMerchOrders(user: CurrentUser): boolean {
  return user.role === "ADMIN" || hasEditorPermission(user, "merch", "canManage");
}

export async function changeMerchOrderStatus(input: {
  actor: CurrentUser;
  orderId: string;
  status: "FULFILLED" | "CANCELLED";
  reason?: string;
}): Promise<
  | { ok: true; alreadyCancelled?: boolean }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "VALIDATION_ERROR" | "CONFLICT" | "MODULE_DISABLED" }
> {
  if (!(await isModuleEnabled("merch"))) {
    return { ok: false, code: "MODULE_DISABLED" };
  }
  if (!canManageMerchOrders(input.actor)) {
    return { ok: false, code: "FORBIDDEN" };
  }
  if (!isUuid(input.orderId)) {
    return { ok: false, code: "NOT_FOUND" };
  }
  if (input.status !== "FULFILLED" && input.status !== "CANCELLED") {
    return { ok: false, code: "VALIDATION_ERROR" };
  }

  const outcome = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "MerchOrder" WHERE id = ${input.orderId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      return { ok: false as const, code: "NOT_FOUND" as const };
    }
    const order = await tx.merchOrder.findUnique({
      where: { id: input.orderId },
      include: { items: true },
    });
    if (!order) {
      return { ok: false as const, code: "NOT_FOUND" as const };
    }

    if (input.status === "CANCELLED" && order.status === "CANCELLED") {
      return { ok: true as const, alreadyCancelled: true };
    }
    if (order.status === "CANCELLED") {
      return { ok: false as const, code: "CONFLICT" as const };
    }
    if (input.status === "FULFILLED") {
      if (order.status !== "CONFIRMED") {
        return { ok: false as const, code: "CONFLICT" as const };
      }
      await tx.merchOrder.update({
        where: { id: order.id },
        data: { status: "FULFILLED" },
      });
      await tx.auditLog.create({
        data: {
          actorId: input.actor.id,
          action: "MERCH_ORDER_FULFILL",
          entityType: "MerchOrder",
          entityId: order.id,
          payload: { status: "FULFILLED" },
        },
      });
      return { ok: true as const };
    }

    if (order.status !== "CONFIRMED" && order.status !== "FULFILLED") {
      return { ok: false as const, code: "CONFLICT" as const };
    }

    for (const item of order.items) {
      await tx.merchProductVariant.update({
        where: { id: item.variantId },
        data: { stock: { increment: item.quantity } },
      });
    }

    if (order.creditsSpent > 0) {
      const existingRefund = await tx.merchCreditLedger.findFirst({
        where: { orderId: order.id, delta: { gt: 0 }, reason: "MERCH_ORDER_REFUND" },
      });
      if (!existingRefund) {
        await tx.merchCreditLedger.create({
          data: {
            userId: order.userId,
            delta: order.creditsSpent,
            reason: "MERCH_ORDER_REFUND",
            orderId: order.id,
            createdById: input.actor.id,
          },
        });
      }
    }

    await tx.merchOrder.update({
      where: { id: order.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledReason: input.reason?.trim() || "Storno správcem",
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: input.actor.id,
        action: "MERCH_ORDER_CANCEL",
        entityType: "MerchOrder",
        entityId: order.id,
        payload: { creditsRefunded: order.creditsSpent },
      },
    });
    return { ok: true as const };
  });

  return outcome;
}

export async function setMerchOrdersArchived(input: {
  actor: CurrentUser;
  orderIds: string[];
  archived: boolean;
}): Promise<
  | { ok: true; updated: number }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "VALIDATION_ERROR" | "MODULE_DISABLED"; message?: string }
> {
  if (!(await isModuleEnabled("merch"))) {
    return { ok: false, code: "MODULE_DISABLED" };
  }
  if (!canManageMerchOrders(input.actor)) {
    return { ok: false, code: "FORBIDDEN" };
  }
  const ids = [...new Set(input.orderIds.filter((id) => isUuid(id)))];
  if (ids.length === 0) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Vyberte alespoň jednu objednávku." };
  }
  const orders = await prisma.merchOrder.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true, archivedAt: true },
  });
  if (orders.length !== ids.length) {
    return { ok: false, code: "NOT_FOUND" };
  }
  if (input.archived) {
    const blocked = orders.filter((order) => order.status !== "FULFILLED" && order.status !== "CANCELLED");
    if (blocked.length > 0) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: "Archivovat lze jen vyřízené nebo stornované objednávky. Nevyřízenou objednávku nejdřív vyřiďte nebo stornujte.",
      };
    }
  }
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    for (const order of orders) {
      await tx.merchOrder.update({
        where: { id: order.id },
        data: { archivedAt: input.archived ? now : null },
      });
      await tx.auditLog.create({
        data: {
          actorId: input.actor.id,
          action: input.archived ? "MERCH_ORDER_ARCHIVE" : "MERCH_ORDER_UNARCHIVE",
          entityType: "MerchOrder",
          entityId: order.id,
          payload: { archived: input.archived },
        },
      });
    }
  });
  return { ok: true, updated: orders.length };
}

export async function archiveClosedMerchOrders(input: {
  actor: CurrentUser;
}): Promise<
  | { ok: true; updated: number }
  | { ok: false; code: "FORBIDDEN" | "MODULE_DISABLED" }
> {
  if (!(await isModuleEnabled("merch"))) {
    return { ok: false, code: "MODULE_DISABLED" };
  }
  if (!canManageMerchOrders(input.actor)) {
    return { ok: false, code: "FORBIDDEN" };
  }
  const orders = await prisma.merchOrder.findMany({
    where: {
      archivedAt: null,
      status: { in: ["FULFILLED", "CANCELLED"] },
    },
    select: { id: true },
  });
  if (orders.length === 0) {
    return { ok: true, updated: 0 };
  }
  const result = await setMerchOrdersArchived({
    actor: input.actor,
    orderIds: orders.map((order) => order.id),
    archived: true,
  });
  if (!result.ok) {
    return { ok: false, code: result.code === "MODULE_DISABLED" ? "MODULE_DISABLED" : "FORBIDDEN" };
  }
  return result;
}
