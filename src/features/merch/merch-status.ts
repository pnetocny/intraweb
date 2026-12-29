export type MerchProductStatus = "ACTIVE" | "DRAFT" | "ARCHIVED";

export const MERCH_PRODUCT_STATUS_LABELS: Record<MerchProductStatus, string> = {
  ACTIVE: "Aktivní",
  DRAFT: "V přípravě",
  ARCHIVED: "Archivovaný",
};

export const MERCH_PRODUCT_STATUS_BADGE_CLASS: Record<MerchProductStatus, string> = {
  ACTIVE: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
  DRAFT: "bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  ARCHIVED: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
};

export function isMerchProductStatus(value: string): value is MerchProductStatus {
  return value === "ACTIVE" || value === "DRAFT" || value === "ARCHIVED";
}

export function merchProductStatusLabel(status: string): string {
  return isMerchProductStatus(status) ? MERCH_PRODUCT_STATUS_LABELS[status] : status;
}

export function isReaderVisibleMerchProduct(product: {
  status: string;
  deletedAt: Date | null;
}): boolean {
  return product.status === "ACTIVE" && product.deletedAt === null;
}

export type MerchProductTab = "vse" | "aktivni" | "priprava" | "archiv" | "kos";

export function parseMerchProductTab(value: string): MerchProductTab {
  if (value === "aktivni" || value === "priprava" || value === "archiv" || value === "kos") {
    return value;
  }
  return "vse";
}

export type MerchOrderTab = "fronta" | "k-vyrizeni" | "vyrizene" | "stornovane" | "archiv";

export function parseMerchOrderTab(value: string): MerchOrderTab {
  if (value === "k-vyrizeni" || value === "vyrizene" || value === "stornovane" || value === "archiv") {
    return value;
  }
  return "fronta";
}

export const MERCH_ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING_CONFIRMATION: "Čeká na potvrzení",
  CONFIRMED: "K vyřízení",
  FULFILLED: "Vyřízeno",
  CANCELLED: "Stornováno",
};
