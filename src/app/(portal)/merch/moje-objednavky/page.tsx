export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listOwnMerchOrders } from "@/features/merch/merch-orders";
import { MerchOrdersList } from "@/features/merch/MerchOrdersList";

export default async function MerchOrdersPage() {
  const user = await requirePortalUser();
  await requireEnabledModule("merch");
  const orders = await listOwnMerchOrders(user);
  return (
    <div>
      <PageHeader title="Moje objednávky" description="Přehled vašich merch objednávek." />
      <MerchOrdersList orders={orders} />
    </div>
  );
}
