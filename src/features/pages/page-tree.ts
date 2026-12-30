export type PageTreeNodeInput = {
  id: string;
  title: string;
  slug: string;
  parentId: string | null;
  sortOrder: number;
  isHub: boolean;
};

export type PageTreeNode<T extends PageTreeNodeInput> = T & {
  depth: number;
  children: Array<PageTreeNode<T>>;
};

export function comparePagesByOrder<T extends { sortOrder: number; title: string }>(left: T, right: T): number {
  if (left.sortOrder !== right.sortOrder) {
    return left.sortOrder - right.sortOrder;
  }
  return left.title.localeCompare(right.title, "cs");
}

export function wouldCreatePageCycle(input: {
  pageId: string;
  parentId: string | null;
  parentById: ReadonlyMap<string, string | null>;
}): boolean {
  if (!input.parentId) {
    return false;
  }
  if (input.parentId === input.pageId) {
    return true;
  }
  const seen = new Set<string>([input.pageId]);
  let current: string | null = input.parentId;
  while (current) {
    if (seen.has(current)) {
      return true;
    }
    seen.add(current);
    current = input.parentById.get(current) ?? null;
  }
  return false;
}

export function collectDescendantIds(
  pageId: string,
  childrenByParent: ReadonlyMap<string | null, readonly string[]>,
): string[] {
  const result: string[] = [];
  const stack = [...(childrenByParent.get(pageId) ?? [])];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) {
      continue;
    }
    result.push(current);
    stack.push(...(childrenByParent.get(current) ?? []));
  }
  return result;
}

export function buildPageTree<T extends PageTreeNodeInput>(pages: readonly T[]): Array<PageTreeNode<T>> {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const childrenByParent = new Map<string | null, T[]>();

  for (const page of pages) {
    const parentVisible = page.parentId !== null && byId.has(page.parentId);
    const parentKey = parentVisible ? page.parentId : null;
    const list = childrenByParent.get(parentKey) ?? [];
    list.push(page);
    childrenByParent.set(parentKey, list);
  }

  const attach = (parentId: string | null, depth: number): Array<PageTreeNode<T>> => {
    const siblings = [...(childrenByParent.get(parentId) ?? [])].sort(comparePagesByOrder);
    return siblings.map((page) => ({
      ...page,
      depth,
      children: attach(page.id, depth + 1),
    }));
  };

  return attach(null, 0);
}

export function flattenPageTree<T extends PageTreeNodeInput>(
  nodes: ReadonlyArray<PageTreeNode<T>>,
): Array<PageTreeNode<T>> {
  const flat: Array<PageTreeNode<T>> = [];
  const walk = (items: ReadonlyArray<PageTreeNode<T>>) => {
    for (const item of items) {
      flat.push(item);
      if (item.children.length > 0) {
        walk(item.children);
      }
    }
  };
  walk(nodes);
  return flat;
}

export function visibleReaderParentId(
  page: { parentId: string | null },
  accessibleIds: ReadonlySet<string>,
): string | null {
  if (page.parentId && accessibleIds.has(page.parentId)) {
    return page.parentId;
  }
  return null;
}
