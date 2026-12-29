import type { GroupCategory, PrismaClient } from "@/generated/prisma/client";
import { GROUP_CATALOG, LEGACY_GROUP_REMAP } from "@/lib/group-catalog";

type GroupClient = Pick<PrismaClient, "groupDefinition" | "userGroup" | "contentAudience">;

async function reassignGroupId(prisma: GroupClient, fromId: string, toId: string): Promise<void> {
  const memberships = await prisma.userGroup.findMany({ where: { groupId: fromId } });
  for (const membership of memberships) {
    const existing = await prisma.userGroup.findUnique({
      where: { userId_groupId: { userId: membership.userId, groupId: toId } },
    });
    if (existing) {
      await prisma.userGroup.delete({
        where: { userId_groupId: { userId: membership.userId, groupId: fromId } },
      });
    } else {
      await prisma.userGroup.update({
        where: { userId_groupId: { userId: membership.userId, groupId: fromId } },
        data: { groupId: toId },
      });
    }
  }

  const audiences = await prisma.contentAudience.findMany({ where: { groupId: fromId } });
  for (const audience of audiences) {
    const existing = await prisma.contentAudience.findUnique({
      where: {
        entityType_entityId_groupId: {
          entityType: audience.entityType,
          entityId: audience.entityId,
          groupId: toId,
        },
      },
    });
    if (existing) {
      await prisma.contentAudience.delete({ where: { id: audience.id } });
    } else {
      await prisma.contentAudience.update({
        where: { id: audience.id },
        data: { groupId: toId },
      });
    }
  }
}

export async function upsertGroupCatalog(prisma: GroupClient): Promise<Map<string, string>> {
  const groups = new Map<string, string>();
  for (const group of GROUP_CATALOG) {
    const row = await prisma.groupDefinition.upsert({
      where: { category_code: { category: group.category, code: group.code } },
      update: { name: group.name, isActive: true, source: "AD" },
      create: { ...group, source: "AD", isActive: true },
    });
    groups.set(`${group.category}:${group.code}`, row.id);
  }
  return groups;
}

export async function remapLegacyGroups(prisma: GroupClient): Promise<void> {
  for (const mapping of LEGACY_GROUP_REMAP) {
    const [from, to] = await Promise.all([
      prisma.groupDefinition.findUnique({
        where: { category_code: { category: mapping.category, code: mapping.fromCode } },
      }),
      prisma.groupDefinition.findUnique({
        where: { category_code: { category: mapping.category, code: mapping.toCode } },
      }),
    ]);
    if (!from || !to || from.id === to.id) {
      continue;
    }
    await reassignGroupId(prisma, from.id, to.id);
    await prisma.groupDefinition.delete({ where: { id: from.id } });
  }

  const allowed = new Set(GROUP_CATALOG.map((entry) => `${entry.category}:${entry.code}`));
  const leftovers = await prisma.groupDefinition.findMany({
    where: {
      source: "AD",
      OR: [
        { category: "location" as GroupCategory, code: { in: ["ZLIN", "OSTRAVA", "BRNO"] } },
      ],
    },
  });
  for (const leftover of leftovers) {
    if (allowed.has(`${leftover.category}:${leftover.code}`)) {
      continue;
    }
    const remainingUsers = await prisma.userGroup.count({ where: { groupId: leftover.id } });
    const remainingAudience = await prisma.contentAudience.count({ where: { groupId: leftover.id } });
    if (remainingUsers === 0 && remainingAudience === 0) {
      await prisma.groupDefinition.delete({ where: { id: leftover.id } });
    } else {
      await prisma.groupDefinition.update({
        where: { id: leftover.id },
        data: { isActive: false },
      });
    }
  }
}
