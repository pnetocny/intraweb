export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requireManagementAccess } from "@/lib/portal-access";
import { listManagedMerchProducts } from "@/features/merch/merch-admin";
import { listManagedMerchOrders } from "@/features/merch/merch-orders";
import { listCreditBalances } from "@/features/merch/merch-credits";
import { getMerchCreditToCzkRate } from "@/features/merch/merch-settings";
import { MerchAdmin } from "@/features/merch/MerchAdmin";

export default async function ManageMerchPage() {
  const user = await requireManagementAccess("merch");
  const [products, orders, credits, creditToCzkRate] = await Promise.all([
    listManagedMerchProducts(),
    listManagedMerchOrders(),
    user.role === "ADMIN" ? listCreditBalances() : Promise.resolve([]),
    getMerchCreditToCzkRate(),
  ]);
  return (
    <div>
      <PageHeader title="Správa merche" description="Produkty, varianty, kredity a stavy objednávek." />
      <MerchAdmin
        products={products.map((product) => ({
          id: product.id,
          name: product.name,
          slug: product.slug,
          description: product.description,
          creditPrice: product.creditPrice,
          isActive: product.isActive,
          variants: product.variants.map((variant) => ({
            id: variant.id,
            sku: variant.sku,
            size: variant.size,
            color: variant.color,
            stock: variant.stock,
            isActive: variant.isActive,
          })),
        }))}
        orders={orders.map((order) => ({
          id: order.id,
          status: order.status,
          creditsSpent: order.creditsSpent,
          cashTopUpCzk: order.cashTopUpCzk,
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
      />
    </div>
  );
}
