export const MERCH_CONSENT_TEXT_VERSION = "2026-v1";
export const MERCH_SEED_LEDGER_REASON = "SEED_INITIAL";
export const DEFAULT_CREDIT_TO_CZK_RATE = 1;

export type MerchPriceLine = {
  quantity: number;
  creditPrice: number;
};

export type MerchCheckoutQuote = {
  totalCredits: number;
  availableCredits: number;
  creditsSpent: number;
  cashTopUpCzk: number;
  creditToCzkRate: number;
};

export function parseCreditToCzkRate(settings: unknown): number {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    return DEFAULT_CREDIT_TO_CZK_RATE;
  }
  const raw = "creditToCzkRate" in settings ? settings.creditToCzkRate : undefined;
  if (raw === undefined || raw === null || raw === "") {
    return DEFAULT_CREDIT_TO_CZK_RATE;
  }
  const value = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("Kurz kreditů musí být kladné celé číslo.");
  }
  return value;
}

export function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

export function computeMerchCheckout(input: {
  items: MerchPriceLine[];
  availableCredits: number;
  creditToCzkRate: number;
}): MerchCheckoutQuote {
  if (!Number.isInteger(input.creditToCzkRate) || input.creditToCzkRate <= 0) {
    throw new Error("Kurz kreditů musí být kladné celé číslo.");
  }
  const totalCredits = input.items.reduce((sum, item) => {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new Error("Množství musí být kladné celé číslo.");
    }
    if (!Number.isInteger(item.creditPrice) || item.creditPrice < 0) {
      throw new Error("Cena v kreditech není platná.");
    }
    return sum + item.quantity * item.creditPrice;
  }, 0);
  const availableCredits = Math.max(0, Math.trunc(input.availableCredits));
  const creditsSpent = Math.min(availableCredits, totalCredits);
  const cashTopUpCzk = (totalCredits - creditsSpent) * input.creditToCzkRate;
  return {
    totalCredits,
    availableCredits,
    creditsSpent,
    cashTopUpCzk,
    creditToCzkRate: input.creditToCzkRate,
  };
}

export function payrollConsentLabel(cashTopUpCzk: number): string {
  return `Souhlasím se srážkou částky ${cashTopUpCzk} Kč ze mzdy.`;
}

const MERCH_SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL", "3XL", "4XL", "5XL"] as const;

export function compareMerchSizes(left: string | null | undefined, right: string | null | undefined): number {
  const a = left?.trim() ?? "";
  const b = right?.trim() ?? "";
  if (!a && !b) {
    return 0;
  }
  if (!a) {
    return 1;
  }
  if (!b) {
    return -1;
  }
  const indexA = MERCH_SIZE_ORDER.indexOf(a.toUpperCase() as (typeof MERCH_SIZE_ORDER)[number]);
  const indexB = MERCH_SIZE_ORDER.indexOf(b.toUpperCase() as (typeof MERCH_SIZE_ORDER)[number]);
  const knownA = indexA >= 0;
  const knownB = indexB >= 0;
  if (knownA && knownB) {
    return indexA - indexB;
  }
  if (knownA) {
    return -1;
  }
  if (knownB) {
    return 1;
  }
  return a.localeCompare(b, "cs");
}

export function compareMerchVariants(
  left: { color: string | null; size: string | null },
  right: { color: string | null; size: string | null },
): number {
  const colorCmp = (left.color ?? "").localeCompare(right.color ?? "", "cs");
  if (colorCmp !== 0) {
    return colorCmp;
  }
  return compareMerchSizes(left.size, right.size);
}

export function sortMerchVariants<T extends { color: string | null; size: string | null }>(variants: T[]): T[] {
  return [...variants].sort(compareMerchVariants);
}

export function variantCombinationKey(size: string | null | undefined, color: string | null | undefined): string {
  return `${size?.trim() ?? ""}::${color?.trim() ?? ""}`;
}

export function normalizeOptionalLabel(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
