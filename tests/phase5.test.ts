import "dotenv/config";
import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { compareMerchSizes, computeMerchCheckout } from "@/features/merch/merch-pricing";
import { listReaderMerchProducts } from "@/features/merch/merch-catalog";
import { getCreditBalance } from "@/features/merch/merch-credits";
import { changeMerchOrderStatus, placeMerchOrder, previewMerchOrder } from "@/features/merch/merch-orders";
import { buildPayrollCsv } from "@/features/merch/merch-export";
import { searchPortal } from "@/lib/search";
import { MODULE_KEYS } from "@/lib/module-keys";
import { setMerchCreditToCzkRate } from "@/features/merch/merch-settings";

async function loadIdentity(email: string): Promise<CurrentUser | null> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    return null;
  }
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    groups: user.groups.map((membership) => ({
      category: membership.group.category,
      code: membership.group.code,
      isActive: membership.group.isActive,
    })),
    editorPermissions: user.editorPermissions,
  };
}

async function hoodieVariant(color: string, size: string) {
  const variant = await prisma.merchProductVariant.findFirst({
    where: { sku: `MIKINA-${size}-${color === "bílá" ? "BILA" : "CERNA"}` },
  });
  if (!variant) {
    throw new Error(`Chybí varianta mikiny ${size} / ${color}. Spusťte seed.`);
  }
  return variant;
}

async function restoreUserCredits(userId: string, target: number, actorId: string) {
  const current = await getCreditBalance(userId);
  const delta = target - current;
  if (delta !== 0) {
    await prisma.merchCreditLedger.create({
      data: { userId, delta, reason: "TEST_RESTORE", createdById: actorId },
    });
  }
}

describe("řazení velikostí merche", () => {
  it("řadí konfekční velikosti od nejmenší, ne podle abecedy", () => {
    expect(["L", "M", "S", "XL", "XS", "XXL"].sort(compareMerchSizes)).toEqual(["XS", "S", "M", "L", "XL", "XXL"]);
  });
});

describe("výpočet dynamického doplatku", () => {
  it("při dostatku kreditů je doplatek 0", () => {
    expect(
      computeMerchCheckout({
        items: [{ quantity: 1, creditPrice: 1200 }],
        availableCredits: 1500,
        creditToCzkRate: 1,
      }),
    ).toMatchObject({ totalCredits: 1200, creditsSpent: 1200, cashTopUpCzk: 0 });
  });

  it("při částečném zůstatku dopočte doplatek", () => {
    expect(
      computeMerchCheckout({
        items: [{ quantity: 1, creditPrice: 1200 }],
        availableCredits: 500,
        creditToCzkRate: 1,
      }),
    ).toMatchObject({ creditsSpent: 500, cashTopUpCzk: 700 });
  });

  it("při nule kreditů je celá částka doplatek", () => {
    expect(
      computeMerchCheckout({
        items: [{ quantity: 1, creditPrice: 1200 }],
        availableCredits: 0,
        creditToCzkRate: 1,
      }),
    ).toMatchObject({ creditsSpent: 0, cashTopUpCzk: 1200 });
  });

  it("jiný kurz násobí chybějící kredity", () => {
    expect(
      computeMerchCheckout({
        items: [{ quantity: 1, creditPrice: 1200 }],
        availableCredits: 500,
        creditToCzkRate: 2,
      }),
    ).toMatchObject({ creditsSpent: 500, cashTopUpCzk: 1400 });
  });
});

describe("merch objednávky, audience a export", () => {
  const createdOrderIds: string[] = [];

  afterEach(async () => {
    const t5 = await loadIdentity("t5@intraweb.local");
    if (!t5) {
      return;
    }
    await setMerchCreditToCzkRate(1, t5.id);
    for (const orderId of createdOrderIds.splice(0)) {
      const order = await prisma.merchOrder.findUnique({ where: { id: orderId } });
      if (order && order.status !== "CANCELLED") {
        await changeMerchOrderStatus({ actor: t5, orderId, status: "CANCELLED", reason: "úklid testu" });
      }
    }
    const t1 = await loadIdentity("t1@intraweb.local");
    const t2 = await loadIdentity("t2@intraweb.local");
    if (t1) {
      await restoreUserCredits(t1.id, 1500, t5.id);
    }
    if (t2) {
      await restoreUserCredits(t2.id, 500, t5.id);
    }
  });

  it("T2 s doplatkem bez souhlasu dostane 422, se souhlasem CONFIRMED", async () => {
    const t2 = await loadIdentity("t2@intraweb.local");
    if (!t2) {
      throw new Error("Chybí T2.");
    }
    const variant = await hoodieVariant("černá", "L");
    const preview = await previewMerchOrder({
      actor: t2,
      items: [{ variantId: variant.id, quantity: 1 }],
    });
    expect(preview.ok).toBe(true);
    if (!preview.ok) {
      return;
    }
    expect(preview.quote.cashTopUpCzk).toBe(700);
    const denied = await placeMerchOrder({
      actor: t2,
      items: [{ variantId: variant.id, quantity: 1 }],
      payrollDeductionConsent: false,
      expectedCreditsSpent: preview.quote.creditsSpent,
      expectedCashTopUpCzk: preview.quote.cashTopUpCzk,
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.code).toBe("VALIDATION_ERROR");
    }
    const confirmed = await placeMerchOrder({
      actor: t2,
      items: [{ variantId: variant.id, quantity: 1 }],
      payrollDeductionConsent: true,
      expectedCreditsSpent: preview.quote.creditsSpent,
      expectedCashTopUpCzk: preview.quote.cashTopUpCzk,
    });
    expect(confirmed.ok).toBe(true);
    if (confirmed.ok) {
      createdOrderIds.push(confirmed.orderId);
      const stored = await prisma.merchOrder.findUnique({ where: { id: confirmed.orderId } });
      expect(stored?.status).toBe("CONFIRMED");
      expect(stored?.cashTopUpCzk).toBe(700);
      expect(stored?.payrollDeductionConsentTextVersion).toBe("2026-v1");
    }
  });

  it("souhlas nelze udělit za jiného uživatele", async () => {
    const t2 = await loadIdentity("t2@intraweb.local");
    const t5 = await loadIdentity("t5@intraweb.local");
    if (!t2 || !t5) {
      throw new Error("Chybí T2/T5.");
    }
    const variant = await hoodieVariant("černá", "M");
    const result = await placeMerchOrder({
      actor: t5,
      orderUserId: t2.id,
      items: [{ variantId: variant.id, quantity: 1 }],
      payrollDeductionConsent: true,
      expectedCreditsSpent: 0,
      expectedCashTopUpCzk: 1200,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("VALIDATION_ERROR");
      expect(result.details?.[0]?.issue).toBe("consent_on_behalf_forbidden");
    }
  });

  it("odmítne změněný expectedCashTopUpCzk kódem CONFLICT", async () => {
    const t2 = await loadIdentity("t2@intraweb.local");
    if (!t2) {
      throw new Error("Chybí T2.");
    }
    const variant = await hoodieVariant("černá", "S");
    const preview = await previewMerchOrder({
      actor: t2,
      items: [{ variantId: variant.id, quantity: 1 }],
    });
    expect(preview.ok).toBe(true);
    if (!preview.ok) {
      return;
    }
    const conflict = await placeMerchOrder({
      actor: t2,
      items: [{ variantId: variant.id, quantity: 1 }],
      payrollDeductionConsent: true,
      expectedCreditsSpent: preview.quote.creditsSpent,
      expectedCashTopUpCzk: preview.quote.cashTopUpCzk + 1,
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(conflict.code).toBe("CONFLICT");
      expect(conflict.quote?.cashTopUpCzk).toBe(preview.quote.cashTopUpCzk);
    }
  });

  it("odmítne vyprodanou i neaktivní variantu", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    if (!t1) {
      throw new Error("Chybí T1.");
    }
    const soldOut = await hoodieVariant("bílá", "XS");
    const sold = await placeMerchOrder({
      actor: t1,
      items: [{ variantId: soldOut.id, quantity: 1 }],
      payrollDeductionConsent: false,
      expectedCreditsSpent: 1200,
      expectedCashTopUpCzk: 0,
    });
    expect(sold.ok).toBe(false);
    if (!sold.ok) {
      expect(sold.code).toBe("OUT_OF_STOCK");
    }

    const inactive = await hoodieVariant("černá", "XL");
    await prisma.merchProductVariant.update({ where: { id: inactive.id }, data: { isActive: false } });
    try {
      const missing = await placeMerchOrder({
        actor: t1,
        items: [{ variantId: inactive.id, quantity: 1 }],
        payrollDeductionConsent: false,
        expectedCreditsSpent: 1200,
        expectedCashTopUpCzk: 0,
      });
      expect(missing.ok).toBe(false);
      if (!missing.ok) {
        expect(missing.code).toBe("NOT_FOUND");
      }
    } finally {
      await prisma.merchProductVariant.update({ where: { id: inactive.id }, data: { isActive: true } });
    }
  });

  it("T1 nevidí a neobjedná EPA produkt", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t2 = await loadIdentity("t2@intraweb.local");
    if (!t1 || !t2) {
      throw new Error("Chybí T1/T2.");
    }
    const polo = await prisma.merchProduct.findUnique({
      where: { slug: "epa-polo-tricko" },
      include: { variants: true },
    });
    const variant = polo?.variants[0];
    if (!polo || !variant) {
      throw new Error("Chybí EPA varianta.");
    }
    const originalStatus = polo.status;
    const originalDeletedAt = polo.deletedAt;
    if (originalStatus !== "ACTIVE" || originalDeletedAt !== null) {
      await prisma.merchProduct.update({
        where: { id: polo.id },
        data: { status: "ACTIVE", deletedAt: null },
      });
    }
    try {
      const t1Catalog = await listReaderMerchProducts(t1);
      const t2Catalog = await listReaderMerchProducts(t2);
      expect(t1Catalog.some((product) => product.slug === "epa-polo-tricko")).toBe(false);
      expect(t2Catalog.some((product) => product.slug === "epa-polo-tricko")).toBe(true);
      const hoodie = t1Catalog.find((product) => product.slug === "firemni-mikina");
      const hoodieSizes = [...new Set((hoodie?.variants ?? []).map((variant) => variant.size).filter(Boolean))];
      expect(hoodieSizes).toEqual(["XS", "S", "M", "L", "XL", "XXL"]);
      const denied = await placeMerchOrder({
        actor: t1,
        items: [{ variantId: variant.id, quantity: 1 }],
        payrollDeductionConsent: false,
        expectedCreditsSpent: 600,
        expectedCashTopUpCzk: 0,
      });
      expect(denied.ok).toBe(false);
      if (!denied.ok) {
        expect(denied.code).toBe("NOT_FOUND");
      }
      const hits = await searchPortal({ user: t1, query: "EPA polo", enabledModules: [...MODULE_KEYS] });
      expect(hits.some((hit) => hit.href.includes("epa-polo-tricko"))).toBe(false);
    } finally {
      if (originalStatus !== "ACTIVE" || originalDeletedAt !== null) {
        await prisma.merchProduct.update({
          where: { id: polo.id },
          data: { status: originalStatus, deletedAt: originalDeletedAt },
        });
      }
    }
  });

  it("storno je idempotentní a vrátí sklad i kredity", async () => {
    const t1 = await loadIdentity("t1@intraweb.local");
    const t5 = await loadIdentity("t5@intraweb.local");
    if (!t1 || !t5) {
      throw new Error("Chybí T1/T5.");
    }
    const variant = await hoodieVariant("černá", "XXL");
    const stockBefore = variant.stock;
    const preview = await previewMerchOrder({
      actor: t1,
      items: [{ variantId: variant.id, quantity: 1 }],
    });
    expect(preview.ok).toBe(true);
    if (!preview.ok) {
      return;
    }
    expect(preview.quote.cashTopUpCzk).toBe(0);
    const placed = await placeMerchOrder({
      actor: t1,
      items: [{ variantId: variant.id, quantity: 1 }],
      payrollDeductionConsent: false,
      expectedCreditsSpent: preview.quote.creditsSpent,
      expectedCashTopUpCzk: preview.quote.cashTopUpCzk,
    });
    expect(placed.ok).toBe(true);
    if (!placed.ok) {
      return;
    }
    createdOrderIds.push(placed.orderId);
    const afterOrder = await prisma.merchProductVariant.findUniqueOrThrow({ where: { id: variant.id } });
    expect(afterOrder.stock).toBe(stockBefore - 1);
    const firstCancel = await changeMerchOrderStatus({
      actor: t5,
      orderId: placed.orderId,
      status: "CANCELLED",
      reason: "test storno",
    });
    expect(firstCancel.ok).toBe(true);
    const secondCancel = await changeMerchOrderStatus({
      actor: t5,
      orderId: placed.orderId,
      status: "CANCELLED",
      reason: "test storno znovu",
    });
    expect(secondCancel.ok).toBe(true);
    if (secondCancel.ok) {
      expect(secondCancel.alreadyCancelled).toBe(true);
    }
    const restored = await prisma.merchProductVariant.findUniqueOrThrow({ where: { id: variant.id } });
    expect(restored.stock).toBe(stockBefore);
    const refunds = await prisma.merchCreditLedger.findMany({
      where: { orderId: placed.orderId, reason: "MERCH_ORDER_REFUND" },
    });
    expect(refunds).toHaveLength(1);
    expect(await getCreditBalance(t1.id)).toBe(1500);
  });

  it("CSV export pro mzdovku má BOM, středník, escaping a jen ADMIN data", async () => {
    const t2 = await loadIdentity("t2@intraweb.local");
    const t5 = await loadIdentity("t5@intraweb.local");
    if (!t2 || !t5) {
      throw new Error("Chybí T2/T5.");
    }
    await prisma.user.update({
      where: { id: t2.id },
      data: { name: "=Hacker" },
    });
    try {
      const variant = await hoodieVariant("černá", "L");
      const preview = await previewMerchOrder({
        actor: t2,
        items: [{ variantId: variant.id, quantity: 1 }],
      });
      if (!preview.ok) {
        throw new Error("Preview selhalo.");
      }
      const placed = await placeMerchOrder({
        actor: t2,
        items: [{ variantId: variant.id, quantity: 1 }],
        payrollDeductionConsent: true,
        expectedCreditsSpent: preview.quote.creditsSpent,
        expectedCashTopUpCzk: preview.quote.cashTopUpCzk,
      });
      expect(placed.ok).toBe(true);
      if (placed.ok) {
        createdOrderIds.push(placed.orderId);
      }
      const csv = await buildPayrollCsv();
      expect(csv.startsWith("\uFEFF")).toBe(true);
      expect(csv).toContain(";");
      expect(csv).toContain("'=Hacker");
      expect(csv).toContain("Číslo objednávky");
      expect(csv).toContain("Souhlas (ANO)");
    } finally {
      await prisma.user.update({
        where: { id: t2.id },
        data: { name: "T2 Zaměstnanec EPA Ostrava, Skelet" },
      });
    }
  });
});
