export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requireCategoryManagement } from "@/lib/portal-access";
import { listManagedCategories } from "@/features/taxonomy/category-service";
import { CategoriesAdmin } from "@/features/admin/CategoriesAdmin";

export default async function ManageCategoriesPage() {
  await requireCategoryManagement();
  const categories = await listManagedCategories();
  return (
    <div>
      <PageHeader
        title="Kategorie"
        description="Společné kategorie aktualit a dokumentů. Smazání s obsahem vyžaduje přesun do jiné kategorie."
      />
      <CategoriesAdmin categories={categories} />
    </div>
  );
}
