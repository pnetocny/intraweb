import { prisma } from "@/lib/db";
import { loadAudienceMap, replaceAudience } from "@/lib/audience";
import { EMPTY_BLOCKNOTE_BODY, parseBlockNoteBody, validateBlockNoteContent } from "@/lib/blocknote-content";
import { validateAndAttachBodyMedia } from "@/features/media/media-service";
import { canPreviewContent, canReadPublishedContent, filterReaderContent } from "@/lib/content-access";
import { lifecycleDatesForStatus } from "@/lib/content-lifecycle";
import { slugifyTitle } from "@/lib/slug";
import type { CurrentUser } from "@/lib/current-user";
import type { Prisma } from "@/generated/prisma/client";
import { isUuid } from "@/lib/uuid";
import {
  collectDescendantIds,
  comparePagesByOrder,
  wouldCreatePageCycle,
} from "@/features/pages/page-tree";

export type PageWriteIssue =
  | "not_found"
  | "invalid_body"
  | "unsafe_url"
  | "invalid_color"
  | "self_parent"
  | "cycle"
  | "parent_not_found"
  | "invalid_sort_order"
  | "children_action_required"
  | "invalid_reparent";

async function loadParentMap(): Promise<Map<string, string | null>> {
  const rows = await prisma.page.findMany({
    where: { deletedAt: null },
    select: { id: true, parentId: true },
  });
  return new Map(rows.map((row) => [row.id, row.parentId]));
}

async function loadChildrenMap(): Promise<Map<string | null, string[]>> {
  const rows = await prisma.page.findMany({
    where: { deletedAt: null },
    select: { id: true, parentId: true },
  });
  const map = new Map<string | null, string[]>();
  for (const row of rows) {
    const list = map.get(row.parentId) ?? [];
    list.push(row.id);
    map.set(row.parentId, list);
  }
  return map;
}

export async function validatePageParent(input: {
  pageId?: string;
  parentId: string | null;
}): Promise<{ ok: true } | { ok: false; issue: PageWriteIssue }> {
  if (!input.parentId) {
    return { ok: true };
  }
  if (!isUuid(input.parentId)) {
    return { ok: false, issue: "parent_not_found" };
  }
  if (input.pageId && input.parentId === input.pageId) {
    return { ok: false, issue: "self_parent" };
  }
  const parent = await prisma.page.findFirst({
    where: { id: input.parentId, deletedAt: null },
    select: { id: true },
  });
  if (!parent) {
    return { ok: false, issue: "parent_not_found" };
  }
  if (input.pageId) {
    const parentById = await loadParentMap();
    if (wouldCreatePageCycle({ pageId: input.pageId, parentId: input.parentId, parentById })) {
      return { ok: false, issue: "cycle" };
    }
  }
  return { ok: true };
}

function parseSortOrder(value: unknown, fallback: number): { ok: true; value: number } | { ok: false } {
  if (value === undefined) {
    return { ok: true, value: fallback };
  }
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 9999) {
    return { ok: false };
  }
  return { ok: true, value: parsed };
}

async function nextSiblingSortOrder(parentId: string | null): Promise<number> {
  const last = await prisma.page.findFirst({
    where: { deletedAt: null, parentId },
    orderBy: [{ sortOrder: "desc" }, { title: "desc" }],
    select: { sortOrder: true },
  });
  return (last?.sortOrder ?? 0) + 10;
}

export async function listReaderPages(user: CurrentUser) {
  const pages = await prisma.page.findMany({
    where: { deletedAt: null, status: "PUBLISHED" },
    orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
  });
  const audiences = await loadAudienceMap(
    "PAGE",
    pages.map((page) => page.id),
  );
  return filterReaderContent({
    user,
    items: pages,
    audiences,
    moduleEnabled: true,
    moduleKey: "dashboard",
  }).sort(comparePagesByOrder);
}

export async function getReaderPageBySlug(user: CurrentUser, slug: string) {
  const page = await prisma.page.findFirst({ where: { slug, deletedAt: null, status: "PUBLISHED" } });
  if (!page) {
    return null;
  }
  const audiences = await loadAudienceMap("PAGE", [page.id]);
  if (
    !canReadPublishedContent({
      user,
      targetGroups: audiences.get(page.id) ?? [],
      moduleEnabled: true,
      status: page.status,
      moduleKey: "dashboard",
    })
  ) {
    return null;
  }
  return page;
}

export async function listReaderChildPages(user: CurrentUser, parentId: string) {
  const pages = await listReaderPages(user);
  return pages.filter((page) => page.parentId === parentId).sort(comparePagesByOrder);
}

export async function getReaderParentPage(user: CurrentUser, parentId: string | null) {
  if (!parentId) {
    return null;
  }
  const parent = await prisma.page.findFirst({
    where: { id: parentId, deletedAt: null, status: "PUBLISHED" },
    select: { id: true, slug: true, title: true, status: true },
  });
  if (!parent) {
    return null;
  }
  const audiences = await loadAudienceMap("PAGE", [parent.id]);
  if (
    !canReadPublishedContent({
      user,
      targetGroups: audiences.get(parent.id) ?? [],
      moduleEnabled: true,
      status: parent.status,
      moduleKey: "dashboard",
    })
  ) {
    return null;
  }
  return { id: parent.id, slug: parent.slug, title: parent.title };
}

export async function listManagedPages(user: CurrentUser, options?: { trash?: boolean }) {
  const pages = await prisma.page.findMany({
    where: options?.trash ? { deletedAt: { not: null } } : { deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
  });
  const [audiences, audienceRows, childRows] = await Promise.all([
    loadAudienceMap(
      "PAGE",
      pages.map((page) => page.id),
    ),
    prisma.contentAudience.findMany({
      where: { entityType: "PAGE", entityId: { in: pages.map((page) => page.id) } },
      select: { entityId: true, groupId: true },
    }),
    prisma.page.groupBy({
      by: ["parentId"],
      where: { deletedAt: null, parentId: { in: pages.map((page) => page.id) } },
      _count: { _all: true },
    }),
  ]);
  const groupIdMap = new Map<string, string[]>();
  for (const row of audienceRows) {
    const list = groupIdMap.get(row.entityId) ?? [];
    list.push(row.groupId);
    groupIdMap.set(row.entityId, list);
  }
  const childCountMap = new Map<string, number>();
  for (const row of childRows) {
    if (row.parentId) {
      childCountMap.set(row.parentId, row._count._all);
    }
  }
  return pages
    .filter((page) =>
      canPreviewContent({
        user,
        targetGroups: audiences.get(page.id) ?? [],
        moduleEnabled: true,
        status: page.status,
        moduleKey: "pages",
      }),
    )
    .map((page) => ({
      ...page,
      groupIds: groupIdMap.get(page.id) ?? [],
      childCount: childCountMap.get(page.id) ?? 0,
    }));
}

export async function getManagedPage(user: CurrentUser, id: string) {
  if (!isUuid(id)) {
    return null;
  }
  const page = await prisma.page.findFirst({ where: { id, deletedAt: null } });
  if (!page) {
    return null;
  }
  const [audiences, audienceRows] = await Promise.all([
    loadAudienceMap("PAGE", [page.id]),
    prisma.contentAudience.findMany({
      where: { entityType: "PAGE", entityId: page.id },
      select: { groupId: true },
    }),
  ]);
  if (
    !canPreviewContent({
      user,
      targetGroups: audiences.get(page.id) ?? [],
      moduleEnabled: true,
      status: page.status,
      moduleKey: "pages",
    })
  ) {
    return null;
  }
  return {
    ...page,
    groupIds: audienceRows.map((row) => row.groupId),
  };
}

async function uniquePageSlug(base: string, excludeId?: string): Promise<string> {
  let slug = slugifyTitle(base);
  let suffix = 2;
  while (true) {
    const existing = await prisma.page.findUnique({ where: { slug } });
    if (!existing || existing.id === excludeId) {
      return slug;
    }
    slug = `${slugifyTitle(base)}-${suffix}`;
    suffix += 1;
  }
}

export async function createPage(input: {
  user: CurrentUser;
  title: string;
  slug?: string;
  body: unknown;
  groupIds: string[];
  parentId?: string | null;
  sortOrder?: unknown;
  isHub?: boolean;
}) {
  const body = parseBlockNoteBody(input.body) ?? EMPTY_BLOCKNOTE_BODY;
  const validation = validateBlockNoteContent(body);
  if (!validation.ok) {
    return { ok: false as const, issue: validation.issue };
  }
  const parentId = input.parentId ?? null;
  const parentCheck = await validatePageParent({ parentId });
  if (!parentCheck.ok) {
    return parentCheck;
  }
  const sortParsed = parseSortOrder(input.sortOrder, await nextSiblingSortOrder(parentId));
  if (!sortParsed.ok) {
    return { ok: false as const, issue: "invalid_sort_order" as const };
  }
  const page = await prisma.page.create({
    data: {
      title: input.title.trim(),
      slug: await uniquePageSlug(input.slug?.trim() || input.title),
      body: body as Prisma.InputJsonValue,
      authorId: input.user.id,
      status: "DRAFT",
      parentId,
      sortOrder: sortParsed.value,
      isHub: input.isHub === true,
    },
  });
  const mediaResult = await validateAndAttachBodyMedia({
    user: input.user,
    entityType: "PAGE",
    entityId: page.id,
    body,
  });
  if (!mediaResult.ok) {
    await prisma.page.delete({ where: { id: page.id } });
    return { ok: false as const, issue: mediaResult.issue };
  }
  await replaceAudience("PAGE", page.id, input.groupIds);
  return { ok: true as const, page };
}

export async function updatePage(input: {
  user: CurrentUser;
  id: string;
  title?: string;
  body?: unknown;
  groupIds?: string[];
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  parentId?: string | null;
  sortOrder?: unknown;
  isHub?: boolean;
}) {
  if (!isUuid(input.id)) {
    return { ok: false as const, issue: "not_found" as const };
  }
  const page = await prisma.page.findFirst({ where: { id: input.id, deletedAt: null } });
  if (!page) {
    return { ok: false as const, issue: "not_found" as const };
  }
  const audiences = await loadAudienceMap("PAGE", [page.id]);
  if (
    !canPreviewContent({
      user: input.user,
      targetGroups: audiences.get(page.id) ?? [],
      moduleEnabled: true,
      status: page.status,
      moduleKey: "pages",
    })
  ) {
    return { ok: false as const, issue: "not_found" as const };
  }

  let bodyJson: Prisma.InputJsonValue | undefined;
  if (input.body !== undefined) {
    const parsed = parseBlockNoteBody(input.body);
    if (!parsed) {
      return { ok: false as const, issue: "invalid_body" as const };
    }
    const validation = validateBlockNoteContent(parsed);
    if (!validation.ok) {
      return { ok: false as const, issue: validation.issue };
    }
    const mediaResult = await validateAndAttachBodyMedia({
      user: input.user,
      entityType: "PAGE",
      entityId: page.id,
      body: parsed,
    });
    if (!mediaResult.ok) {
      return { ok: false as const, issue: mediaResult.issue };
    }
    bodyJson = parsed as Prisma.InputJsonValue;
  }

  const parentId = input.parentId !== undefined ? input.parentId : page.parentId;
  if (input.parentId !== undefined) {
    const parentCheck = await validatePageParent({ pageId: page.id, parentId });
    if (!parentCheck.ok) {
      return parentCheck;
    }
  }
  const sortParsed = parseSortOrder(input.sortOrder, page.sortOrder);
  if (!sortParsed.ok) {
    return { ok: false as const, issue: "invalid_sort_order" as const };
  }

  const status = input.status ?? page.status;
  const dates = lifecycleDatesForStatus({
    nextStatus: status,
    previousStatus: page.status,
    publishedAt: page.publishedAt,
    archivedAt: page.archivedAt,
  });

  const updated = await prisma.page.update({
    where: { id: page.id },
    data: {
      title: input.title?.trim() ?? page.title,
      slug:
        input.title && input.title.trim() !== page.title
          ? await uniquePageSlug(input.title, page.id)
          : page.slug,
      body: bodyJson ?? (page.body as Prisma.InputJsonValue),
      status,
      parentId,
      sortOrder: sortParsed.value,
      isHub: input.isHub ?? page.isHub,
      publishedAt: dates.publishedAt,
      archivedAt: dates.archivedAt,
    },
  });
  if (input.groupIds) {
    await replaceAudience("PAGE", page.id, input.groupIds);
  }
  return { ok: true as const, page: updated };
}

export async function movePageSortOrder(input: {
  user: CurrentUser;
  id: string;
  direction: "up" | "down";
}) {
  const page = await getManagedPage(input.user, input.id);
  if (!page) {
    return { ok: false as const, issue: "not_found" as const };
  }
  const siblings = await prisma.page.findMany({
    where: { deletedAt: null, parentId: page.parentId },
    orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
  });
  const managed = await listManagedPages(input.user);
  const managedIds = new Set(managed.map((item) => item.id));
  const visibleSiblings = siblings.filter((item) => managedIds.has(item.id)).sort(comparePagesByOrder);
  const index = visibleSiblings.findIndex((item) => item.id === page.id);
  const swapIndex = input.direction === "up" ? index - 1 : index + 1;
  if (index < 0 || swapIndex < 0 || swapIndex >= visibleSiblings.length) {
    return { ok: true as const, moved: false };
  }
  const current = visibleSiblings[index];
  const swapWith = visibleSiblings[swapIndex];
  if (!current || !swapWith) {
    return { ok: true as const, moved: false };
  }
  const currentOrder = current.sortOrder;
  const otherOrder = swapWith.sortOrder;
  if (currentOrder === otherOrder) {
    await prisma.page.update({
      where: { id: current.id },
      data: { sortOrder: input.direction === "up" ? otherOrder - 1 : otherOrder + 1 },
    });
  } else {
    await prisma.$transaction([
      prisma.page.update({ where: { id: current.id }, data: { sortOrder: otherOrder } }),
      prisma.page.update({ where: { id: swapWith.id }, data: { sortOrder: currentOrder } }),
    ]);
  }
  return { ok: true as const, moved: true };
}

export async function countLiveChildPages(pageId: string): Promise<number> {
  return prisma.page.count({ where: { parentId: pageId, deletedAt: null } });
}

export async function reassignPageChildren(input: {
  pageId: string;
  action: "detach" | "reparent";
  reparentToId?: string | null;
}): Promise<{ ok: true } | { ok: false; issue: PageWriteIssue }> {
  const children = await prisma.page.findMany({
    where: { parentId: input.pageId, deletedAt: null },
    select: { id: true },
  });
  if (children.length === 0) {
    return { ok: true };
  }
  if (input.action === "detach") {
    await prisma.page.updateMany({
      where: { parentId: input.pageId, deletedAt: null },
      data: { parentId: null },
    });
    return { ok: true };
  }
  const targetId = input.reparentToId ?? null;
  if (!targetId || targetId === input.pageId) {
    return { ok: false, issue: "invalid_reparent" };
  }
  const childrenMap = await loadChildrenMap();
  const descendants = new Set(collectDescendantIds(input.pageId, childrenMap));
  if (descendants.has(targetId)) {
    return { ok: false, issue: "cycle" };
  }
  const parentCheck = await validatePageParent({ parentId: targetId });
  if (!parentCheck.ok) {
    return parentCheck;
  }
  await prisma.page.updateMany({
    where: { parentId: input.pageId, deletedAt: null },
    data: { parentId: targetId },
  });
  return { ok: true };
}

export async function trashPageWithChildren(input: {
  user: CurrentUser;
  id: string;
  childrenAction?: "detach" | "reparent";
  reparentToId?: string | null;
}): Promise<{ ok: true } | { ok: false; issue: PageWriteIssue | "forbidden" }> {
  const page = await prisma.page.findFirst({ where: { id: input.id, deletedAt: null } });
  if (!page) {
    return { ok: false, issue: "not_found" };
  }
  const childCount = await countLiveChildPages(page.id);
  if (childCount > 0 && !input.childrenAction) {
    return { ok: false, issue: "children_action_required" };
  }
  if (childCount > 0 && input.childrenAction) {
    const reassigned = await reassignPageChildren({
      pageId: page.id,
      action: input.childrenAction,
      reparentToId: input.reparentToId,
    });
    if (!reassigned.ok) {
      return reassigned;
    }
  }
  const { moveContentToTrash } = await import("@/features/admin/trash-service");
  const moved = await moveContentToTrash({ user: input.user, entityType: "PAGE", id: page.id });
  if (!moved.ok) {
    return moved;
  }
  return { ok: true };
}
