import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import {
  createMerchProduct,
  deleteMerchVariant,
  permanentlyDeleteMerchProduct,
  trashMerchProduct,
  updateMerchProduct,
  upsertMerchVariant,
} from "@/features/merch/merch-admin";
import { getReaderMerchProductBySlug, listReaderMerchProducts } from "@/features/merch/merch-catalog";
import { changeMerchOrderStatus, placeMerchOrder, previewMerchOrder, setMerchOrdersArchived } from "@/features/merch/merch-orders";
import { getCreditBalance } from "@/features/merch/merch-credits";
import { GET as readerProductRoute } from "@/app/api/v1/merch/products/[id]/route";
import { POST as archiveOrdersRoute } from "@/app/api/v1/merch/admin/orders/archive/route";
import { searchPortal } from "@/lib/search";
import { MODULE_KEYS } from "@/lib/module-keys";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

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

describe("životní cyklus merch produktů, variant a objednávek", () => {
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdSkus: string[] = [];

  afterEach(async () => {
    authState.user = null;
    const admin = await loadIdentity("t5@intraweb.local");
    if (createdOrderIds.length > 0 && admin) {
      for (const orderId of createdOrderIds) {
        const order = await prisma.merchOrder.findUnique({ where: { id: orderId } });
        if (order && order.status !== "CANCELLED") {
          await changeMerchOrderStatus({ actor: admin, orderId, status: "CANCELLED", reason: "úklid testu" });
        }
      }
      await prisma.merchCreditLedger.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.merchOrderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.merchOrder.deleteMany({ where: { id: { in: createdOrderIds } } });
      createdOrderIds.length = 0;
    }
    const reader = await loadIdentity("t1@intraweb.local");
    if (reader && admin) {
      const current = await getCreditBalance(reader.id);
      if (current !== 1500) {
        await prisma.merchCreditLedger.create({
          data: { userId: reader.id, delta: 1500 - current, reason: "TEST_RESTORE", createdById: admin.id },
        });
      }
    }
    if (createdSkus.length > 0) {
      await prisma.merchProductVariant.deleteMany({ where: { sku: { in: createdSkus } } });
      createdSkus.length = 0;
    }
    if (createdProductIds.length > 0) {
      await prisma.contentAudience.deleteMany({
        where: { entityType: "MERCH_PRODUCT", entityId: { in: createdProductIds } },
      });
      await prisma.merchProduct.deleteMany({ where: { id: { in: createdProductIds } } });
      createdProductIds.length = 0;
    }
  });

  it("skryje DRAFT, ARCHIVED i smazaný produkt v katalogu, hledání i objednávce", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const reader = await loadIdentity("t1@intraweb.local");
    if (!admin || !reader) {
      throw new Error("Chybí T5 nebo T1.");
    }
    authState.user = reader;

    const created = await createMerchProduct({
      actor: admin,
      name: "Testovací mikina lifecycle",
      description: "Produkt pro kontrolu stavů.",
      creditPrice: 10,
      status: "DRAFT",
      defaultStock: 3,
      defaultColor: "černá",
      defaultSize: "M",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    createdProductIds.push(created.product.id);
    const variant = created.product.variants[0];
    if (!variant) {
      throw new Error("Chybí výchozí varianta.");
    }

    expect((await listReaderMerchProducts(reader)).some((product) => product.id === created.product.id)).toBe(false);
    expect(await getReaderMerchProductBySlug(reader, created.product.slug)).toBeNull();
    const draftHits = await searchPortal({ user: reader, query: "Testovací mikina lifecycle", enabledModules: [...MODULE_KEYS] });
    expect(draftHits.some((hit) => hit.href.includes(created.product.slug))).toBe(false);
    const draftApi = await readerProductRoute(new Request(`http://localhost/api/v1/merch/products/${created.product.slug}`), {
      params: Promise.resolve({ id: created.product.slug }),
    });
    expect(draftApi.status).toBe(404);
    const draftOrder = await placeMerchOrder({
      actor: reader,
      items: [{ variantId: variant.id, quantity: 1 }],
      payrollDeductionConsent: false,
      expectedCreditsSpent: 10,
      expectedCashTopUpCzk: 0,
    });
    expect(draftOrder.ok).toBe(false);
    if (!draftOrder.ok) {
      expect(draftOrder.code).toBe("NOT_FOUND");
    }

    const activated = await updateMerchProduct({ actor: admin, id: created.product.id, status: "ACTIVE" });
    expect(activated.ok).toBe(true);
    expect(await getReaderMerchProductBySlug(reader, created.product.slug)).not.toBeNull();

    const archived = await updateMerchProduct({ actor: admin, id: created.product.id, status: "ARCHIVED" });
    expect(archived.ok).toBe(true);
    expect(await getReaderMerchProductBySlug(reader, created.product.slug)).toBeNull();
    const archivedApi = await readerProductRoute(new Request(`http://localhost/api/v1/merch/products/${created.product.id}`), {
      params: Promise.resolve({ id: created.product.id }),
    });
    expect(archivedApi.status).toBe(404);

    await updateMerchProduct({ actor: admin, id: created.product.id, status: "ACTIVE" });
    const trashed = await trashMerchProduct({ actor: admin, id: created.product.id });
    expect(trashed.ok).toBe(true);
    expect(await getReaderMerchProductBySlug(reader, created.product.slug)).toBeNull();
    const deletedOrder = await placeMerchOrder({
      actor: reader,
      items: [{ variantId: variant.id, quantity: 1 }],
      payrollDeductionConsent: false,
      expectedCreditsSpent: 10,
      expectedCashTopUpCzk: 0,
    });
    expect(deletedOrder.ok).toBe(false);
    if (!deletedOrder.ok) {
      expect(deletedOrder.code).toBe("NOT_FOUND");
    }
  });

  it("smaže nepoužitou variantu a variantu s objednávkou jen deaktivuje", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const reader = await loadIdentity("t1@intraweb.local");
    if (!admin || !reader) {
      throw new Error("Chybí T5 nebo T1.");
    }
    const hoodie = await prisma.merchProduct.findUnique({ where: { slug: "firemni-mikina" } });
    if (!hoodie) {
      throw new Error("Chybí seedovaná mikina.");
    }

    const unused = await upsertMerchVariant({
      actor: admin,
      productId: hoodie.id,
      sku: "TEST-MIKINA-SEDA-XXXL",
      size: "XXXL",
      color: "šedá",
      stock: 2,
    });
    expect(unused.ok).toBe(true);
    if (!unused.ok) {
      return;
    }
    createdSkus.push(unused.variant.sku);
    const removed = await deleteMerchVariant({
      actor: admin,
      productId: hoodie.id,
      variantId: unused.variant.id,
    });
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      expect(removed.deleted).toBe(true);
    }
    expect(await prisma.merchProductVariant.findUnique({ where: { id: unused.variant.id } })).toBeNull();
    createdSkus.length = 0;

    const ordered = await upsertMerchVariant({
      actor: admin,
      productId: hoodie.id,
      sku: "TEST-MIKINA-SEDA-XXL",
      size: "XXL",
      color: "šedá",
      stock: 2,
    });
    expect(ordered.ok).toBe(true);
    if (!ordered.ok) {
      return;
    }
    createdSkus.push(ordered.variant.sku);
    const preview = await previewMerchOrder({
      actor: reader,
      items: [{ variantId: ordered.variant.id, quantity: 1 }],
    });
    expect(preview.ok).toBe(true);
    if (!preview.ok) {
      return;
    }
    const placed = await placeMerchOrder({
      actor: reader,
      items: [{ variantId: ordered.variant.id, quantity: 1 }],
      payrollDeductionConsent: preview.quote.cashTopUpCzk > 0,
      expectedCreditsSpent: preview.quote.creditsSpent,
      expectedCashTopUpCzk: preview.quote.cashTopUpCzk,
    });
    expect(placed.ok).toBe(true);
    if (placed.ok) {
      createdOrderIds.push(placed.orderId);
    }
    const deactivated = await deleteMerchVariant({
      actor: admin,
      productId: hoodie.id,
      variantId: ordered.variant.id,
    });
    expect(deactivated.ok).toBe(true);
    if (deactivated.ok) {
      expect(deactivated.deleted).toBe(false);
      if (!deactivated.deleted) {
        expect(deactivated.variant.isActive).toBe(false);
        expect(deactivated.variant.stock).toBe(0);
      }
    }
    const kept = await prisma.merchProductVariant.findUnique({ where: { id: ordered.variant.id } });
    expect(kept).not.toBeNull();
    expect(kept?.isActive).toBe(false);
  });

  it("archivuje FULFILLED i CANCELLED a odmítne archivaci CONFIRMED", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const reader = await loadIdentity("t1@intraweb.local");
    if (!admin || !reader) {
      throw new Error("Chybí T5 nebo T1.");
    }
    authState.user = admin;
    const variant = await prisma.merchProductVariant.findFirst({
      where: { sku: "MIKINA-L-CERNA" },
    });
    if (!variant) {
      throw new Error("Chybí varianta mikiny L / černá.");
    }

    async function placeOne() {
      const preview = await previewMerchOrder({
        actor: reader!,
        items: [{ variantId: variant!.id, quantity: 1 }],
      });
      if (!preview.ok) {
        throw new Error("Preview selhalo.");
      }
      const placed = await placeMerchOrder({
        actor: reader!,
        items: [{ variantId: variant!.id, quantity: 1 }],
        payrollDeductionConsent: preview.quote.cashTopUpCzk > 0,
        expectedCreditsSpent: preview.quote.creditsSpent,
        expectedCashTopUpCzk: preview.quote.cashTopUpCzk,
      });
      if (!placed.ok) {
        throw new Error("Objednávka se nepodařila.");
      }
      createdOrderIds.push(placed.orderId);
      return placed.orderId;
    }

    const confirmedId = await placeOne();
    const denied = await setMerchOrdersArchived({ actor: admin, orderIds: [confirmedId], archived: true });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.code).toBe("VALIDATION_ERROR");
    }
    const deniedApi = await archiveOrdersRoute(
      new Request("http://localhost/api/v1/merch/admin/orders/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: confirmedId, archived: true }),
      }),
    );
    expect(deniedApi.status).toBe(422);

    const fulfilledId = await placeOne();
    const fulfilled = await changeMerchOrderStatus({ actor: admin, orderId: fulfilledId, status: "FULFILLED" });
    expect(fulfilled.ok).toBe(true);
    const archivedFulfilled = await setMerchOrdersArchived({ actor: admin, orderIds: [fulfilledId], archived: true });
    expect(archivedFulfilled.ok).toBe(true);
    expect((await prisma.merchOrder.findUniqueOrThrow({ where: { id: fulfilledId } })).archivedAt).not.toBeNull();

    const cancelledId = await placeOne();
    const cancelled = await changeMerchOrderStatus({
      actor: admin,
      orderId: cancelledId,
      status: "CANCELLED",
      reason: "test archivace",
    });
    expect(cancelled.ok).toBe(true);
    const archivedCancelled = await setMerchOrdersArchived({ actor: admin, orderIds: [cancelledId], archived: true });
    expect(archivedCancelled.ok).toBe(true);

    await changeMerchOrderStatus({ actor: admin, orderId: confirmedId, status: "CANCELLED", reason: "úklid testu" });
  });

  it("odmítne trvalé smazání produktu s historickou objednávkou", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const reader = await loadIdentity("t1@intraweb.local");
    if (!admin || !reader) {
      throw new Error("Chybí T5 nebo T1.");
    }
    const created = await createMerchProduct({
      actor: admin,
      name: "Testovací produkt s objednávkou",
      description: "Nelze trvale smazat.",
      creditPrice: 5,
      status: "ACTIVE",
      defaultStock: 2,
      defaultColor: "černá",
      defaultSize: "UNI",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    createdProductIds.push(created.product.id);
    const variant = created.product.variants[0];
    if (!variant) {
      throw new Error("Chybí varianta.");
    }
    const preview = await previewMerchOrder({
      actor: reader,
      items: [{ variantId: variant.id, quantity: 1 }],
    });
    expect(preview.ok).toBe(true);
    if (!preview.ok) {
      return;
    }
    const placed = await placeMerchOrder({
      actor: reader,
      items: [{ variantId: variant.id, quantity: 1 }],
      payrollDeductionConsent: preview.quote.cashTopUpCzk > 0,
      expectedCreditsSpent: preview.quote.creditsSpent,
      expectedCashTopUpCzk: preview.quote.cashTopUpCzk,
    });
    expect(placed.ok).toBe(true);
    if (placed.ok) {
      createdOrderIds.push(placed.orderId);
    }
    const denied = await permanentlyDeleteMerchProduct({ actor: admin, id: created.product.id });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.issue).toBe("has_orders");
      expect(denied.message).toBe("Produkt má historické objednávky, použijte Archivovat");
    }
  });
});
