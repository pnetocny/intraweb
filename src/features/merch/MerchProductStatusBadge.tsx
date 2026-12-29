import {
  MERCH_PRODUCT_STATUS_BADGE_CLASS,
  merchProductStatusLabel,
  type MerchProductStatus,
} from "@/features/merch/merch-status";

export function MerchProductStatusBadge({
  status,
  deleted = false,
}: {
  status: MerchProductStatus | string;
  deleted?: boolean;
}) {
  if (deleted) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        <span className="inline-flex h-6 items-center rounded-full bg-[var(--status-danger-bg)] px-2 text-[length:12px] font-semibold leading-4 text-[var(--status-danger)]">
          V koši
        </span>
        <span className="text-[length:12px] leading-4 text-[var(--text-muted)]">
          (původně {merchProductStatusLabel(status)})
        </span>
      </span>
    );
  }
  const known = status === "ACTIVE" || status === "DRAFT" || status === "ARCHIVED" ? status : null;
  return (
    <span
      className={`inline-flex h-6 items-center rounded-full px-2 text-[length:12px] font-semibold leading-4 ${
        known ? MERCH_PRODUCT_STATUS_BADGE_CLASS[known] : "bg-[var(--surface-muted)] text-[var(--text-primary)]"
      }`}
    >
      {merchProductStatusLabel(status)}
    </span>
  );
}
