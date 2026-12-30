import type { ContentStatus } from "@/lib/content-status";

export type LifecycleDates = {
  publishedAt: Date | null;
  archivedAt: Date | null;
};

export function lifecycleDatesForStatus(input: {
  nextStatus: ContentStatus;
  previousStatus: ContentStatus;
  publishedAt: Date | null;
  archivedAt: Date | null;
  now?: Date;
}): LifecycleDates {
  const now = input.now ?? new Date();
  if (input.nextStatus === "PUBLISHED") {
    return {
      publishedAt: input.publishedAt ?? now,
      archivedAt: null,
    };
  }
  if (input.nextStatus === "ARCHIVED") {
    return {
      publishedAt: input.publishedAt,
      archivedAt: now,
    };
  }
  return {
    publishedAt: input.publishedAt,
    archivedAt: input.previousStatus === "ARCHIVED" ? null : input.archivedAt,
  };
}
