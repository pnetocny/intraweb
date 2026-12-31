import { compareManagedItems, type ManageSort } from "@/lib/content-status";
import { matchesQuery } from "@/features/admin/manage-list";

export type ManagedPageTreeItem = {
  id: string;
  title: string;
  slug: string;
  parentId: string | null;
  sortOrder: number;
  isHub: boolean;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
  archivedAt: Date | null;
  deletedAt: Date | null;
  childCount: number;
};

function sortSiblings<T extends ManagedPageTreeItem>(items: T[], sort: ManageSort): T[] {
  if (sort === "poradi") {
    return [...items].sort((left, right) => {
      if (left.sortOrder !== right.sortOrder) {
        return left.sortOrder - right.sortOrder;
      }
      return left.title.localeCompare(right.title, "cs");
    });
  }
  return [...items].sort((left, right) => compareManagedItems(left, right, sort));
}

export function filterManagedPagesWithAncestors<T extends { id: string; title: string; parentId: string | null }>(
  pages: T[],
  query: string,
): T[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return pages;
  }
  const byId = new Map(pages.map((page) => [page.id, page]));
  const keepIds = new Set<string>();
  for (const page of pages) {
    if (!matchesQuery(page.title, trimmed)) {
      continue;
    }
    keepIds.add(page.id);
    let ancestorId = page.parentId;
    const seen = new Set<string>([page.id]);
    while (ancestorId && !seen.has(ancestorId)) {
      seen.add(ancestorId);
      const ancestor = byId.get(ancestorId);
      if (!ancestor) {
        break;
      }
      keepIds.add(ancestor.id);
      ancestorId = ancestor.parentId;
    }
  }
  return pages.filter((page) => keepIds.has(page.id));
}

export function arrangeManagedPages<T extends ManagedPageTreeItem>(
  pages: T[],
  sort: ManageSort,
  trash: boolean,
): Array<
  T & {
    depth: number;
    effectiveParentId: string | null;
    visibleChildCount: number;
    canMoveUp: boolean;
    canMoveDown: boolean;
  }
> {
  if (trash) {
    return [...pages]
      .sort((left, right) => compareManagedItems(left, right, sort === "poradi" ? "nejnovejsi" : sort))
      .map((page) => ({
        ...page,
        depth: 0,
        effectiveParentId: null,
        visibleChildCount: 0,
        canMoveUp: false,
        canMoveDown: false,
      }));
  }

  const ids = new Set(pages.map((page) => page.id));
  const byParent = new Map<string | null, T[]>();
  for (const page of pages) {
    const parentKey = page.parentId && ids.has(page.parentId) ? page.parentId : null;
    const list = byParent.get(parentKey) ?? [];
    list.push(page);
    byParent.set(parentKey, list);
  }

  const ordered: Array<T & { depth: number; effectiveParentId: string | null }> = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const page of sortSiblings(byParent.get(parentId) ?? [], sort)) {
      ordered.push({ ...page, depth, effectiveParentId: parentId });
      walk(page.id, depth + 1);
    }
  };
  walk(null, 0);

  return ordered.map((page) => {
    const parentKey = page.effectiveParentId;
    const siblings = sortSiblings(byParent.get(parentKey) ?? [], "poradi");
    const index = siblings.findIndex((item) => item.id === page.id);
    return {
      ...page,
      visibleChildCount: (byParent.get(page.id) ?? []).length,
      canMoveUp: index > 0,
      canMoveDown: index >= 0 && index < siblings.length - 1,
    };
  });
}
