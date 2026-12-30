import { compareManagedItems, type ManageSort } from "@/lib/content-status";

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

export function arrangeManagedPages<T extends ManagedPageTreeItem>(
  pages: T[],
  sort: ManageSort,
  trash: boolean,
): Array<T & { depth: number; canMoveUp: boolean; canMoveDown: boolean }> {
  if (trash) {
    return [...pages]
      .sort((left, right) => compareManagedItems(left, right, sort === "poradi" ? "nejnovejsi" : sort))
      .map((page) => ({ ...page, depth: 0, canMoveUp: false, canMoveDown: false }));
  }

  const ids = new Set(pages.map((page) => page.id));
  const byParent = new Map<string | null, T[]>();
  for (const page of pages) {
    const parentKey = page.parentId && ids.has(page.parentId) ? page.parentId : null;
    const list = byParent.get(parentKey) ?? [];
    list.push(page);
    byParent.set(parentKey, list);
  }

  const ordered: Array<T & { depth: number }> = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const page of sortSiblings(byParent.get(parentId) ?? [], sort)) {
      ordered.push({ ...page, depth });
      walk(page.id, depth + 1);
    }
  };
  walk(null, 0);

  return ordered.map((page) => {
    const parentKey = page.parentId && ids.has(page.parentId) ? page.parentId : null;
    const siblings = sortSiblings(byParent.get(parentKey) ?? [], "poradi");
    const index = siblings.findIndex((item) => item.id === page.id);
    return {
      ...page,
      canMoveUp: index > 0,
      canMoveDown: index >= 0 && index < siblings.length - 1,
    };
  });
}
