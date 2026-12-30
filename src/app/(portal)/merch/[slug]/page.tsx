export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { getReaderMerchProductBySlug, listReaderMerchProducts } from "@/features/merch/merch-catalog";
import { getCreditBalance } from "@/features/merch/merch-credits";
import { getMerchCreditToCzkRate } from "@/features/merch/merch-settings";
import { MerchShop } from "@/features/merch/MerchShop";

export default async function MerchProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requirePortalUser();
  await requireEnabledModule("merch");
  const { slug } = await params;
  const product = await getReaderMerchProductBySlug(user, slug);
  if (!product) {
    notFound();
  }
  const [products, balance, creditToCzkRate] = await Promise.all([
    listReaderMerchProducts(user),
    getCreditBalance(user.id),
    getMerchCreditToCzkRate(),
  ]);
  return (
    <div>
      <PageHeader
        title={product.name}
        description={product.description}
        actions={
          <Link href="/merch" className={buttonVariants({ variant: "outline" })}>
            Zpět do katalogu
          </Link>
        }
      />
      <MerchShop
        products={products}
        initialBalance={balance}
        creditToCzkRate={creditToCzkRate}
        focusSlug={product.slug}
      />
    </div>
  );
}
