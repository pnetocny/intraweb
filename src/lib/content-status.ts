export type ContentStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export const CONTENT_STATUS_LABELS: Record<ContentStatus, string> = {
  DRAFT: "Koncept",
  PUBLISHED: "Publikováno",
  ARCHIVED: "Archivováno",
};

export const CONTENT_STATUS_BADGE_CLASS: Record<ContentStatus, string> = {
  DRAFT: "bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  PUBLISHED: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
  ARCHIVED: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
};

export function contentStatusLabel(status: string): string {
  if (status === "DRAFT" || status === "PUBLISHED" || status === "ARCHIVED") {
    return CONTENT_STATUS_LABELS[status];
  }
  return status;
}

export function originalStatusHint(status: string): string {
  return `původně ${contentStatusLabel(status)}`;
}

export type ManageStatusTab = "vse" | "publikovane" | "koncepty" | "archiv" | "kos";

export function parseManageStatusTab(value: string, trashAlias: boolean): ManageStatusTab {
  if (trashAlias || value === "kos") {
    return "kos";
  }
  if (value === "publikovane" || value === "koncepty" || value === "archiv") {
    return value;
  }
  return "vse";
}

export function statusForManageTab(tab: ManageStatusTab): ContentStatus | null {
  if (tab === "publikovane") {
    return "PUBLISHED";
  }
  if (tab === "koncepty") {
    return "DRAFT";
  }
  if (tab === "archiv") {
    return "ARCHIVED";
  }
  return null;
}

export type ManageSort =
  | "nejnovejsi"
  | "nejstarsi"
  | "nazev"
  | "nazev-desc"
  | "uprava"
  | "publikovano"
  | "vytvoreno"
  | "poradi";

export function parseManageSort(value: string): ManageSort {
  if (
    value === "nejstarsi" ||
    value === "nazev" ||
    value === "nazev-desc" ||
    value === "uprava" ||
    value === "publikovano" ||
    value === "vytvoreno" ||
    value === "poradi"
  ) {
    return value;
  }
  return "nejnovejsi";
}

export function compareManagedItems<
  T extends {
    title: string;
    updatedAt: Date;
    publishedAt?: Date | null;
    createdAt?: Date;
    sortOrder?: number;
  },
>(left: T, right: T, sort: ManageSort): number {
  if (sort === "nazev") {
    return left.title.localeCompare(right.title, "cs");
  }
  if (sort === "nazev-desc") {
    return right.title.localeCompare(left.title, "cs");
  }
  if (sort === "uprava") {
    return right.updatedAt.getTime() - left.updatedAt.getTime();
  }
  if (sort === "publikovano") {
    const leftTime = left.publishedAt?.getTime() ?? 0;
    const rightTime = right.publishedAt?.getTime() ?? 0;
    if (leftTime !== rightTime) {
      return rightTime - leftTime;
    }
    return left.title.localeCompare(right.title, "cs");
  }
  if (sort === "vytvoreno") {
    const leftTime = (left.createdAt ?? left.updatedAt).getTime();
    const rightTime = (right.createdAt ?? right.updatedAt).getTime();
    if (leftTime !== rightTime) {
      return rightTime - leftTime;
    }
    return left.title.localeCompare(right.title, "cs");
  }
  if (sort === "poradi") {
    const leftOrder = left.sortOrder ?? 0;
    const rightOrder = right.sortOrder ?? 0;
    if (leftOrder !== rightOrder) {
      return leftOrder - rightOrder;
    }
    return left.title.localeCompare(right.title, "cs");
  }
  const leftTime = (left.publishedAt ?? left.createdAt ?? left.updatedAt).getTime();
  const rightTime = (right.publishedAt ?? right.createdAt ?? right.updatedAt).getTime();
  if (sort === "nejstarsi") {
    return leftTime - rightTime;
  }
  return rightTime - leftTime;
}
