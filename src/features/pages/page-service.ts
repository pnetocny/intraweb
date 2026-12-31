import { prisma } from "@/lib/db";
import { loadAudienceMap, replaceAudience } from "@/lib/audience";
import { EMPTY_BLOCKNOTE_BODY, parseBlockNoteBody, validateBlockNoteContent } from "@/lib/blocknote-content";
import { validateAndAttachBodyMedia, validateAndAttachMediaIds } from "@/features/media/media-service";
import { canPreviewContent, canReadPublishedContent, filterReaderContent } from "@/lib/content-access";
import { lifecycleDatesForStatus } from "@/lib/content-lifecycle";
import {
  DEFAULT_PAGE_HERO_HEIGHT_PX,
  parseHeroHeightPx,
  sanitizeHeroText,
  validateOptionalHeroPosition,
  type HeroPosition,
} from "@/lib/hero-config";
import { slugifyTitle } from "@/lib/slug";
import { syncPageIndexSafe } from "@/lib/rag/lifecycle";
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
  | "invalid_hero_height"
  | "invalid_hero_position"
  | "invalid_media"
  | "forbidden_media"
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

export type PageTxClient = Prisma.TransactionClient | typeof prisma;

type SortOrderParseResult =
  | { ok: true; value: number; explicit: boolean }
  | { ok: false };

function parseSortOrder(value: unknown, fallback: number): SortOrderParseResult {
  if (value === undefined) {
    return { ok: true, value: fallback, explicit: false };
  }
  if (value === null || value === "" || typeof value === "boolean") {
    return { ok: false };
  }
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 9999) {
    return { ok: false };
  }
  return { ok: true, value: parsed, explicit: true };
}

function compareSiblingsDeterministic(
  left: { id: string; sortOrder: number; title: string },
  right: { id: string; sortOrder: number; title: string },
): number {
  const order = comparePagesByOrder(left, right);
  if (order !== 0) {
    return order;
  }
  return left.id.localeCompare(right.id);
}

export async function normalizeSiblingSortOrders(
  tx: PageTxClient,
  parentId: string | null,
  options?: { movedId?: string; targetPosition?: number },
): Promise<Array<{ id: string; sortOrder: number }>> {
  const siblings = await tx.page.findMany({
    where: { deletedAt: null, parentId },
    select: { id: true, sortOrder: true, title: true },
  });
  if (siblings.length === 0) {
    return [];
  }

  let ordered: Array<{ id: string; sortOrder: number; title: string }>;
  if (options?.movedId && options.targetPosition !== undefined) {
    const moved = siblings.find((item) => item.id === options.movedId);
    const others = siblings
      .filter((item) => item.id !== options.movedId)
      .sort(compareSiblingsDeterministic);
    if (moved) {
      const insertAt = Math.max(0, Math.min(others.length, options.targetPosition - 1));
      ordered = [...others.slice(0, insertAt), moved, ...others.slice(insertAt)];
    } else {
      ordered = siblings.sort(compareSiblingsDeterministic);
    }
  } else {
    ordered = siblings.sort(compareSiblingsDeterministic);
  }

  const normalized: Array<{ id: string; sortOrder: number }> = [];
  for (let index = 0; index < ordered.length; index += 1) {
    const item = ordered[index];
    if (!item) {
      continue;
    }
    const nextSortOrder = index + 1;
    if (item.sortOrder !== nextSortOrder) {
      await tx.page.update({
        where: { id: item.id },
        data: { sortOrder: nextSortOrder },
      });
    }
    normalized.push({ id: item.id, sortOrder: nextSortOrder });
  }
  return normalized;
}

export async function normalizeAllPageSortOrders(): Promise<{
  groups: number;
  updatedPages: number;
}> {
  return prisma.$transaction(async (tx) => {
    const active = await tx.page.findMany({
      where: { deletedAt: null },
      select: { id: true, parentId: true, sortOrder: true },
    });
    const beforeMap = new Map(active.map((row) => [row.id, row.sortOrder]));
    const parentIds = new Set<string | null>([null]);
    for (const row of active) {
      parentIds.add(row.parentId);
    }
    let updatedPages = 0;
    for (const parentId of parentIds) {
      const normalized = await normalizeSiblingSortOrders(tx, parentId);
      for (const item of normalized) {
        if (beforeMap.get(item.id) !== item.sortOrder) {
          updatedPages += 1;
        }
      }
    }
    return { groups: parentIds.size, updatedPages };
  });
}

async function nextSiblingSortOrder(parentId: string | null): Promise<number> {
  const count = await prisma.page.count({
    where: { deletedAt: null, parentId },
  });
  return count + 1;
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

function parsePageHeroFields(input: {
  heroMediaId?: string | null;
  heroHeightPx?: unknown;
  heroPosition?: unknown;
  heroAlt?: unknown;
  heroTitle?: unknown;
  heroSubtitle?: unknown;
}):
  | {
      ok: true;
      heroMediaId?: string | null;
      heroHeightPx?: number | null;
      heroPosition?: HeroPosition | null;
      heroAlt?: string | null;
      heroTitle?: string | null;
      heroSubtitle?: string | null;
    }
  | { ok: false; issue: PageWriteIssue } {
  let heroMediaId: string | null | undefined;
  if (input.heroMediaId !== undefined) {
    if (input.heroMediaId === null || input.heroMediaId === "") {
      heroMediaId = null;
    } else if (typeof input.heroMediaId === "string" && isUuid(input.heroMediaId)) {
      heroMediaId = input.heroMediaId;
    } else {
      return { ok: false, issue: "invalid_media" };
    }
  }

  let heroHeightPx: number | null | undefined;
  if (input.heroHeightPx !== undefined) {
    if (input.heroHeightPx === null || input.heroHeightPx === "") {
      heroHeightPx = null;
    } else {
      const parsed = parseHeroHeightPx(input.heroHeightPx, DEFAULT_PAGE_HERO_HEIGHT_PX);
      if (parsed === null) {
        return { ok: false, issue: "invalid_hero_height" };
      }
      heroHeightPx = parsed;
    }
  }

  let heroPosition: HeroPosition | null | undefined;
  if (input.heroPosition !== undefined) {
    const parsedPos = validateOptionalHeroPosition(input.heroPosition);
    if (!parsedPos.ok) {
      return { ok: false, issue: "invalid_hero_position" };
    }
    heroPosition = parsedPos.value;
  }

  let heroAlt: string | null | undefined;
  if (input.heroAlt !== undefined) {
    heroAlt = sanitizeHeroText(input.heroAlt, 240);
  }

  let heroTitle: string | null | undefined;
  if (input.heroTitle !== undefined) {
    heroTitle = sanitizeHeroText(input.heroTitle, 120);
  }

  let heroSubtitle: string | null | undefined;
  if (input.heroSubtitle !== undefined) {
    heroSubtitle = sanitizeHeroText(input.heroSubtitle, 240);
  }

  return { ok: true, heroMediaId, heroHeightPx, heroPosition, heroAlt, heroTitle, heroSubtitle };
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
  heroMediaId?: string | null;
  heroHeightPx?: unknown;
  heroPosition?: unknown;
  heroAlt?: unknown;
  heroTitle?: unknown;
  heroSubtitle?: unknown;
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
  const heroParsed = parsePageHeroFields({
    heroMediaId: input.heroMediaId,
    heroHeightPx: input.heroHeightPx,
    heroPosition: input.heroPosition,
    heroAlt: input.heroAlt,
    heroTitle: input.heroTitle,
    heroSubtitle: input.heroSubtitle,
  });
  if (!heroParsed.ok) {
    return heroParsed;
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
      heroMediaId: heroParsed.heroMediaId ?? null,
      heroHeightPx: heroParsed.heroHeightPx ?? null,
      heroPosition: heroParsed.heroPosition ?? null,
      heroAlt: heroParsed.heroAlt ?? null,
      heroTitle: heroParsed.heroTitle ?? null,
      heroSubtitle: heroParsed.heroSubtitle ?? null,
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
  if (heroParsed.heroMediaId) {
    const heroAttach = await validateAndAttachMediaIds({
      user: input.user,
      entityType: "PAGE",
      entityId: page.id,
      mediaIds: [heroParsed.heroMediaId],
      expectedKind: "IMAGE",
    });
    if (!heroAttach.ok) {
      await prisma.page.delete({ where: { id: page.id } });
      return { ok: false as const, issue: heroAttach.issue };
    }
  }
  await replaceAudience("PAGE", page.id, input.groupIds);
  const normalized = await prisma.$transaction((tx) =>
    normalizeSiblingSortOrders(tx, parentId, {
      movedId: page.id,
      targetPosition: sortParsed.explicit ? sortParsed.value : Number.MAX_SAFE_INTEGER,
    }),
  );
  const finalSortOrder = normalized.find((item) => item.id === page.id)?.sortOrder ?? page.sortOrder;
  return { ok: true as const, page: { ...page, sortOrder: finalSortOrder } };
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
  heroMediaId?: string | null;
  heroHeightPx?: unknown;
  heroPosition?: unknown;
  heroAlt?: unknown;
  heroTitle?: unknown;
  heroSubtitle?: unknown;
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

  const previousParentId = page.parentId;
  const parentId = input.parentId !== undefined ? input.parentId : page.parentId;
  const parentChanged = parentId !== previousParentId;
  if (input.parentId !== undefined) {
    const parentCheck = await validatePageParent({ pageId: page.id, parentId });
    if (!parentCheck.ok) {
      return parentCheck;
    }
  }
  const sortParsed = parseSortOrder(input.sortOrder, Math.max(1, page.sortOrder));
  if (!sortParsed.ok) {
    return { ok: false as const, issue: "invalid_sort_order" as const };
  }
  const heroParsed = parsePageHeroFields({
    heroMediaId: input.heroMediaId,
    heroHeightPx: input.heroHeightPx,
    heroPosition: input.heroPosition,
    heroAlt: input.heroAlt,
    heroTitle: input.heroTitle,
    heroSubtitle: input.heroSubtitle,
  });
  if (!heroParsed.ok) {
    return heroParsed;
  }
  if (heroParsed.heroMediaId) {
    const heroAttach = await validateAndAttachMediaIds({
      user: input.user,
      entityType: "PAGE",
      entityId: page.id,
      mediaIds: [heroParsed.heroMediaId],
      expectedKind: "IMAGE",
    });
    if (!heroAttach.ok) {
      return { ok: false as const, issue: heroAttach.issue };
    }
  }

  const status = input.status ?? page.status;
  const dates = lifecycleDatesForStatus({
    nextStatus: status,
    previousStatus: page.status,
    publishedAt: page.publishedAt,
    archivedAt: page.archivedAt,
  });

  const nextSlug =
    input.title && input.title.trim() !== page.title
      ? await uniquePageSlug(input.title, page.id)
      : page.slug;

  const { updated, finalSortOrder } = await prisma.$transaction(async (tx) => {
    const saved = await tx.page.update({
      where: { id: page.id },
      data: {
        title: input.title?.trim() ?? page.title,
        slug: nextSlug,
        body: bodyJson ?? (page.body as Prisma.InputJsonValue),
        status,
        parentId,
        sortOrder: sortParsed.explicit ? sortParsed.value : page.sortOrder,
        isHub: input.isHub ?? page.isHub,
        heroMediaId: heroParsed.heroMediaId !== undefined ? heroParsed.heroMediaId : page.heroMediaId,
        heroHeightPx: heroParsed.heroHeightPx !== undefined ? heroParsed.heroHeightPx : page.heroHeightPx,
        heroPosition: heroParsed.heroPosition !== undefined ? heroParsed.heroPosition : page.heroPosition,
        heroAlt: heroParsed.heroAlt !== undefined ? heroParsed.heroAlt : page.heroAlt,
        heroTitle: heroParsed.heroTitle !== undefined ? heroParsed.heroTitle : page.heroTitle,
        heroSubtitle: heroParsed.heroSubtitle !== undefined ? heroParsed.heroSubtitle : page.heroSubtitle,
        publishedAt: dates.publishedAt,
        archivedAt: dates.archivedAt,
      },
    });
    if (parentChanged) {
      await normalizeSiblingSortOrders(tx, previousParentId);
      const normalized = await normalizeSiblingSortOrders(tx, parentId, {
        movedId: page.id,
        targetPosition: sortParsed.explicit ? sortParsed.value : Number.MAX_SAFE_INTEGER,
      });
      return {
        updated: saved,
        finalSortOrder: normalized.find((item) => item.id === page.id)?.sortOrder ?? saved.sortOrder,
      };
    }
    const normalized = await normalizeSiblingSortOrders(
      tx,
      parentId,
      sortParsed.explicit && sortParsed.value !== page.sortOrder
        ? { movedId: page.id, targetPosition: sortParsed.value }
        : undefined,
    );
    return {
      updated: saved,
      finalSortOrder: normalized.find((item) => item.id === page.id)?.sortOrder ?? saved.sortOrder,
    };
  });
  if (input.groupIds) {
    await replaceAudience("PAGE", page.id, input.groupIds);
  }
  await syncPageIndexSafe(updated.id, input.user.id);
  return { ok: true as const, page: { ...updated, sortOrder: finalSortOrder } };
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
  const managed = await listManagedPages(input.user);
  const managedIds = new Set(managed.map((item) => item.id));

  const moved = await prisma.$transaction(async (tx) => {
    const normalized = await normalizeSiblingSortOrders(tx, page.parentId);
    const visibleSiblings = normalized.filter((item) => managedIds.has(item.id));
    const index = visibleSiblings.findIndex((item) => item.id === page.id);
    const swapIndex = input.direction === "up" ? index - 1 : index + 1;
    if (index < 0 || swapIndex < 0 || swapIndex >= visibleSiblings.length) {
      return false;
    }
    const current = visibleSiblings[index];
    const swapWith = visibleSiblings[swapIndex];
    if (!current || !swapWith) {
      return false;
    }
    await tx.page.update({ where: { id: current.id }, data: { sortOrder: swapWith.sortOrder } });
    await tx.page.update({ where: { id: swapWith.id }, data: { sortOrder: current.sortOrder } });
    return true;
  });

  return { ok: true as const, moved };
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
    select: { id: true, sortOrder: true, title: true },
  });
  if (children.length === 0) {
    return { ok: true };
  }
  if (input.action === "detach") {
    await prisma.$transaction(async (tx) => {
      await tx.page.updateMany({
        where: { parentId: input.pageId, deletedAt: null },
        data: { parentId: null },
      });
      await normalizeSiblingSortOrders(tx, null);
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
  await prisma.$transaction(async (tx) => {
    await tx.page.updateMany({
      where: { parentId: input.pageId, deletedAt: null },
      data: { parentId: targetId },
    });
    await normalizeSiblingSortOrders(tx, targetId);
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
