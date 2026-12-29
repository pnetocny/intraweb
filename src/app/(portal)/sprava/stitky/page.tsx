export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requireTagManagement } from "@/lib/portal-access";
import { prisma } from "@/lib/db";
import { TagsAdmin } from "@/features/admin/TagsAdmin";
import { canCreateManagedTag } from "@/lib/permissions";

export default async function ManageTagsPage() {
  const user = await requireTagManagement();
  const tags = await prisma.tag.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { articles: true, documents: true } } },
  });
  const isAdmin = user.role === "ADMIN";

  return (
    <div>
      <PageHeader
        title="Štítky"
        description={
          isAdmin
            ? "Globální štítky: založení, přejmenování, sloučení a smazání."
            : "Přehled globálních štítků. Nový štítek můžete přidat, pokud máte editorské oprávnění."
        }
      />
      <TagsAdmin
        canCreate={canCreateManagedTag(user)}
        canManage={isAdmin}
        tags={tags.map((tag) => ({
          id: tag.id,
          name: tag.name,
          slug: tag.slug,
          createdAt: tag.createdAt.toISOString(),
          _count: tag._count,
        }))}
      />
    </div>
  );
}
