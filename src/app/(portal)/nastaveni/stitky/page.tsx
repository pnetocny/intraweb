export const instant = false;

import { EmptyState } from "@/components/shared/EmptyState";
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
      <PageHeader title="Štítky" description="Globální štítky a jejich slučování. Slučovat smí jen správce." />
      {tags.length === 0 ? (
        <EmptyState title="Žádné štítky" description="Zatím nejsou založené žádné globální štítky." />
      ) : (
        <TagsAdmin tags={tags} />
      )}
    </div>
  );
}
