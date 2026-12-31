export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { SectionHeroBanner } from "@/components/shared/SectionHeroBanner";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { listReaderMerchProducts } from "@/features/merch/merch-catalog";
import { getCreditBalance } from "@/features/merch/merch-credits";
import { getMerchCreditToCzkRate } from "@/features/merch/merch-settings";
import { MerchShop } from "@/features/merch/MerchShop";

export default async function MerchPage() {
  const user = await requirePortalUser();
  await requireEnabledModule("merch");
  const [products, balance, creditToCzkRate] = await Promise.all([
    listReaderMerchProducts(user),
    getCreditBalance(user.id),
    getMerchCreditToCzkRate(),
  ]);
  return (
    <div className="min-w-0">
      <SectionHeroBanner sectionKey="merch" />
      <PageHeader
        title="Merch"
        description="Katalog firemního merche. Platíte kredity, případný doplatek jde srážkou ze mzdy."
      />
      <MerchShop products={products} initialBalance={balance} creditToCzkRate={creditToCzkRate} />
    </div>
  );
}
