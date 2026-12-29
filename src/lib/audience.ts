import { prisma } from "@/lib/db";
import type { AccessGroup } from "@/lib/permissions";
import type { ContentEntityType } from "@/generated/prisma/client";
import { catalogSortIndex } from "@/lib/group-catalog";

export async function loadAudienceMap(
  entityType: ContentEntityType,
  entityIds: string[],
): Promise<Map<string, AccessGroup[]>> {
  const map = new Map<string, AccessGroup[]>();
  for (const id of entityIds) {
    map.set(id, []);
  }
  if (entityIds.length === 0) {
    return map;
  }

  const rows = await prisma.contentAudience.findMany({
    where: { entityType, entityId: { in: entityIds } },
    include: { group: true },
  });

  for (const row of rows) {
    const current = map.get(row.entityId) ?? [];
    current.push({
      category: row.group.category,
      code: row.group.code,
      isActive: row.group.isActive,
    });
    map.set(row.entityId, current);
  }

  return map;
}

export async function replaceAudience(
  entityType: ContentEntityType,
  entityId: string,
  groupIds: string[],
): Promise<void> {
  await prisma.contentAudience.deleteMany({ where: { entityType, entityId } });
  const unique = [...new Set(groupIds)];
  if (unique.length === 0) {
    return;
  }
  await prisma.contentAudience.createMany({
    data: unique.map((groupId) => ({ entityType, entityId, groupId })),
  });
}

export async function listActiveGroups() {
  const rows = await prisma.groupDefinition.findMany({
    where: { isActive: true },
    select: { id: true, category: true, code: true, name: true },
  });
  return rows.sort((left, right) => {
    const categoryDelta =
      ["division", "location", "position"].indexOf(left.category) -
      ["division", "location", "position"].indexOf(right.category);
    if (categoryDelta !== 0) {
      return categoryDelta;
    }
    return catalogSortIndex(left.category, left.code) - catalogSortIndex(right.category, right.code);
  });
}
