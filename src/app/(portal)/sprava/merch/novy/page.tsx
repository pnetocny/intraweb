export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { requireManagementAccess } from "@/lib/portal-access";
import { canManageMerchCatalog } from "@/features/merch/merch-admin";
import { getMaxMerchImageUploadMb } from "@/features/merch/merch-uploads";
import { MerchProductEditorForm } from "@/features/merch/MerchProductEditorForm";

export default async function NewMerchProductPage() {
  const user = await requireManagementAccess("merch");
  if (!canManageMerchCatalog(user)) {
    notFound();
  }

  return (
    <div>
      <PageHeader
        title="Nový produkt"
        description="Vytvořte nový produkt merche, přidejte obrázky, výchozí varianty a zvolte cílovou skupinu."
        actions={
          <Link href="/sprava/merch" className={buttonVariants({ variant: "outline" })}>
            Zpět na přehled
          </Link>
        }
      />
      <MerchProductEditorForm key="create" mode="create" canManage maxImageUploadMb={getMaxMerchImageUploadMb()} />
    </div>
  );
}
