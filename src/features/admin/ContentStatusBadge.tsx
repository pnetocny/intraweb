import {
  CONTENT_STATUS_BADGE_CLASS,
  contentStatusLabel,
  originalStatusHint,
  type ContentStatus,
} from "@/lib/content-status";

export function ContentStatusBadge({
  status,
  deleted = false,
}: {
  status: ContentStatus | string;
  deleted?: boolean;
}) {
  if (deleted) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        <span className="inline-flex h-6 items-center rounded-full bg-[var(--status-danger-bg)] px-2 text-[length:12px] font-semibold leading-4 text-[var(--status-danger)]">
          V koši
        </span>
        <span className="text-[length:12px] leading-4 text-[var(--text-muted)]">({originalStatusHint(status)})</span>
      </span>
    );
  }
  const known = status === "DRAFT" || status === "PUBLISHED" || status === "ARCHIVED" ? status : null;
  return (
    <span
      className={`inline-flex h-6 items-center rounded-full px-2 text-[length:12px] font-semibold leading-4 ${
        known ? CONTENT_STATUS_BADGE_CLASS[known] : "bg-[var(--surface-muted)] text-[var(--text-primary)]"
      }`}
    >
      {contentStatusLabel(status)}
    </span>
  );
}
