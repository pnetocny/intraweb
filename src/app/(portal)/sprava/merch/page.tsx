export const instant = false;

import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { requireManagementAccess } from "@/lib/portal-access";
import { canManageMerchCatalog, listManagedMerchProducts } from "@/features/merch/merch-admin";
import { listManagedMerchOrders } from "@/features/merch/merch-orders";
import { canManageMerchCredits, listCreditBalances } from "@/features/merch/merch-credits";
import { getMerchCreditToCzkRate } from "@/features/merch/merch-settings";
import { MerchAdmin } from "@/features/merch/MerchAdmin";
import { firstSearchParam } from "@/lib/content-query";
import { parseMerchOrderTab, parseMerchProductTab } from "@/features/merch/merch-status";
import { prisma } from "@/lib/db";

function matchesQuery(haystack: string, query: string): boolean {
  if (!query) {
    return true;
  }
  return haystack.toLocaleLowerCase("cs-CZ").includes(query.toLocaleLowerCase("cs-CZ"));
}

export default async function ManageMerchPage({
  searchParams,
}: {
  searchParams: Promise<{
    zalozka?: string | string[];
    stav?: string | string[];
    q?: string | string[];
    razeni?: string | string[];
    cileni?: string | string[];
    objednavky?: string | string[];
    doplatek?: string | string[];
  }>;
}) {
  const user = await requireManagementAccess("merch");
  const params = await searchParams;
  const section = firstSearchParam(params.zalozka) === "objednavky" ? "objednavky" : firstSearchParam(params.zalozka) === "kredity" ? "kredity" : "produkty";
  const productTab = parseMerchProductTab(firstSearchParam(params.stav));
  const orderTab = parseMerchOrderTab(firstSearchParam(params.objednavky));
  const query = firstSearchParam(params.q);
  const sort = firstSearchParam(params.razeni);
  const targeting = firstSearchParam(params.cileni);
  const payrollOnly = firstSearchParam(params.doplatek) === "1";

  const canManageCredits = canManageMerchCredits(user);
  const [products, orders, credits, creditToCzkRate, groups] = await Promise.all([
    listManagedMerchProducts(),
    listManagedMerchOrders(),
    canManageCredits ? listCreditBalances({ includeInactive: true }) : Promise.resolve([]),
    getMerchCreditToCzkRate(),
    prisma.groupDefinition.findMany({
      where: { isActive: true },
      orderBy: [{ category: "asc" }, { name: "asc" }],
      select: { id: true, category: true, code: true, name: true },
    }),
  ]);

  const liveProducts = products.filter((product) => !product.deletedAt);
  const trashProducts = products.filter((product) => product.deletedAt);
  const productCounts = {
    vse: liveProducts.length,
    aktivni: liveProducts.filter((product) => product.status === "ACTIVE").length,
    priprava: liveProducts.filter((product) => product.status === "DRAFT").length,
    archiv: liveProducts.filter((product) => product.status === "ARCHIVED").length,
    kos: trashProducts.length,
  };
  const productSource = productTab === "kos" ? trashProducts : liveProducts;
  const filteredProducts = productSource
    .filter((product) => {
      if (productTab === "aktivni" && product.status !== "ACTIVE") {
        return false;
      }
      if (productTab === "priprava" && product.status !== "DRAFT") {
        return false;
      }
      if (productTab === "archiv" && product.status !== "ARCHIVED") {
        return false;
      }
      if (targeting === "bez" && product.audience.length > 0) {
        return false;
      }
      if (targeting && targeting !== "bez") {
        const [category, code] = targeting.split(":");
        if (!product.audience.some((group) => group.category === category && group.code === code)) {
          return false;
        }
      }
      const skuHaystack = product.variants.map((variant) => variant.sku).join(" ");
      return matchesQuery(`${product.name} ${skuHaystack}`, query);
    })
    .sort((left, right) => {
      if (sort === "nazev") {
        return left.name.localeCompare(right.name, "cs");
      }
      if (sort === "nazev-desc") {
        return right.name.localeCompare(left.name, "cs");
      }
      if (sort === "cena") {
        return left.creditPrice - right.creditPrice;
      }
      if (sort === "sklad") {
        return right.stockTotal - left.stockTotal;
      }
      if (sort === "nejnovejsi") {
        return right.createdAt.getTime() - left.createdAt.getTime();
      }
      if (left.sortOrder !== right.sortOrder) {
        return left.sortOrder - right.sortOrder;
      }
      return left.name.localeCompare(right.name, "cs");
    });

  const liveOrders = orders.filter((order) => !order.archivedAt);
  const archivedOrders = orders.filter((order) => order.archivedAt);
  const orderCounts = {
    fronta: liveOrders.length,
    "k-vyrizeni": liveOrders.filter((order) => order.status === "CONFIRMED").length,
    vyrizene: liveOrders.filter((order) => order.status === "FULFILLED").length,
    stornovane: liveOrders.filter((order) => order.status === "CANCELLED").length,
    archiv: archivedOrders.length,
  };
  const orderSource = orderTab === "archiv" ? archivedOrders : liveOrders;
  const filteredOrders = orderSource
    .filter((order) => {
      if (orderTab === "k-vyrizeni" && order.status !== "CONFIRMED") {
        return false;
      }
      if (orderTab === "vyrizene" && order.status !== "FULFILLED") {
        return false;
      }
      if (orderTab === "stornovane" && order.status !== "CANCELLED") {
        return false;
      }
      if (payrollOnly && order.cashTopUpCzk <= 0) {
        return false;
      }
      const items = order.items.map((item) => item.product.name).join(" ");
      return matchesQuery(`${order.id} ${order.user.name} ${order.user.email} ${items}`, query);
    })
    .sort((left, right) => {
      if (sort === "nejstarsi") {
        return left.createdAt.getTime() - right.createdAt.getTime();
      }
      return right.createdAt.getTime() - left.createdAt.getTime();
    });

  const canManageCatalog = canManageMerchCatalog(user);
  const canReorderProducts =
    canManageCatalog && productTab !== "kos" && (!sort || sort === "poradi") && !query && !targeting;

  return (
    <div>
      <PageHeader
        title="Správa merche"
        description="Produkty, galerie obrázků, pořadí v e-shopu, varianty, kredity a stavy objednávek."
        actions={
          canManageCatalog ? (
            <Link href="/sprava/merch/novy" className={buttonVariants({ variant: "default" })}>
              + Nový produkt
            </Link>
          ) : undefined
        }
      />
      <Suspense fallback={null}>
        <MerchAdmin
          section={section}
          productTab={productTab}
          orderTab={orderTab}
          productCounts={productCounts}
          orderCounts={orderCounts}
          canManageCatalog={canManageCatalog}
          canReorderProducts={canReorderProducts}
          products={filteredProducts.map((product, index) => ({
            id: product.id,
            name: product.name,
            slug: product.slug,
            description: product.description,
            creditPrice: product.creditPrice,
            status: product.status,
            sortOrder: product.sortOrder,
            deletedAt: product.deletedAt ? product.deletedAt.toISOString() : null,
            stockTotal: product.stockTotal,
            imageCount: product.images.length,
            primaryImageUrl: product.primaryImageUrl,
            canMoveUp: canReorderProducts && index > 0,
            canMoveDown: canReorderProducts && index < filteredProducts.length - 1,
            prevId: index > 0 ? filteredProducts[index - 1]?.id ?? null : null,
            nextId: index < filteredProducts.length - 1 ? filteredProducts[index + 1]?.id ?? null : null,
            audience: product.audience.map((group) => `${group.category}:${group.code}`),
            variants: product.variants.map((variant) => ({
              id: variant.id,
              sku: variant.sku,
              size: variant.size,
              color: variant.color,
              stock: variant.stock,
              isActive: variant.isActive,
              orderCount: variant.orderCount,
            })),
          }))}
          orders={filteredOrders.map((order) => ({
            id: order.id,
            status: order.status,
            creditsSpent: order.creditsSpent,
            cashTopUpCzk: order.cashTopUpCzk,
            createdAt: order.createdAt.toISOString(),
            archivedAt: order.archivedAt ? order.archivedAt.toISOString() : null,
            user: order.user,
            items: order.items.map((item) => ({
              quantity: item.quantity,
              selectedSize: item.selectedSize,
              selectedColor: item.selectedColor,
              product: { name: item.product.name },
            })),
          }))}
          credits={credits}
          creditToCzkRate={creditToCzkRate}
          isAdmin={user.role === "ADMIN"}
          canManageCredits={canManageCredits}
          groups={groups.map((group) => ({
            value: `${group.category}:${group.code}`,
            label: group.name,
          }))}
          creditGroupOptions={groups.map((group) => ({
            category: group.category,
            code: group.code,
            name: group.name,
          }))}
        />
      </Suspense>
    </div>
  );
}
