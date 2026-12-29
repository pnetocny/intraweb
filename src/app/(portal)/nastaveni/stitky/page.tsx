export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requireSettingsAdmin } from "@/lib/portal-access";
import { prisma } from "@/lib/db";
import { TagsAdmin } from "@/features/admin/TagsAdmin";

export default async function TagsSettingsPage() {
  await requireSettingsAdmin();
  const tags = await prisma.tag.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { articles: true, documents: true } } },
  });

  return (
    <div>
      <PageHeader
        title="Štítky"
        description="Globální štítky: založení, přejmenování, sloučení a smazání. Upravovat smí jen správce."
      />
      <TagsAdmin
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
