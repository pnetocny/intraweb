export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { requireManagementAccess } from "@/lib/portal-access";
import { canManageMerchCatalog, getManagedMerchProduct } from "@/features/merch/merch-admin";
import { getMaxMerchImageUploadMb } from "@/features/merch/merch-uploads";
import { MerchProductEditorForm } from "@/features/merch/MerchProductEditorForm";

export default async function EditMerchProductPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireManagementAccess("merch");
  const { id } = await params;
  const product = await getManagedMerchProduct(id);
  if (!product) {
    notFound();
  }

  const canManage = canManageMerchCatalog(user);

  return (
    <div>
      <PageHeader
        title={`Upravit produkt: ${product.name}`}
        description="Globální údaje produktu, galerie obrázků, správa variant a cílová skupina."
        actions={
          <div className="flex flex-wrap gap-2">
            {product.status === "ACTIVE" && !product.deletedAt ? (
              <Link href={`/merch/${product.slug}`} className={buttonVariants({ variant: "outline" })}>
                Zobrazit v katalogu
              </Link>
            ) : null}
            <Link href="/sprava/merch" className={buttonVariants({ variant: "outline" })}>
              Zpět na přehled
            </Link>
          </div>
        }
      />
      <MerchProductEditorForm
        key={product.id}
        mode="edit"
        canManage={canManage}
        maxImageUploadMb={getMaxMerchImageUploadMb()}
        initial={{
          id: product.id,
          name: product.name,
          slug: product.slug,
          description: product.description,
          creditPrice: product.creditPrice,
          status: product.status,
          sortOrder: product.sortOrder,
          deletedAt: product.deletedAt ? product.deletedAt.toISOString() : null,
          groupIds: product.groupIds,
          images: product.images,
          variants: product.variants.map((variant) => ({
            id: variant.id,
            sku: variant.sku,
            size: variant.size,
            color: variant.color,
            stock: variant.stock,
            isActive: variant.isActive,
            orderCount: variant.orderCount,
          })),
        }}
      />
    </div>
  );
}
