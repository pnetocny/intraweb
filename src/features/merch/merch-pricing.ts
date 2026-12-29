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

export const MERCH_COLOR_PRESETS = ["bílá", "černá", "tmavě modrá", "šedá", "bez barvy / uni"] as const;
export const MERCH_SIZE_PRESETS = ["XS", "S", "M", "L", "XL", "XXL", "UNI", "250 ml", "350 ml", "500 ml", "750 ml", "1 l"] as const;
export const MERCH_DEFAULT_COLOR = "bez barvy / uni";
export const MERCH_DEFAULT_SIZE = "UNI";

function parseMerchVolumeMl(value: string): number | null {
  const normalized = value.trim().toLocaleLowerCase("cs-CZ").replace(",", ".");
  const liters = normalized.match(/^(\d+(?:\.\d+)?)\s*l$/);
  if (liters) {
    return Math.round(Number(liters[1]) * 1000);
  }
  const milliliters = normalized.match(/^(\d+(?:\.\d+)?)\s*ml$/);
  if (milliliters) {
    return Math.round(Number(milliliters[1]));
  }
  return null;
}

function merchSizeRank(value: string): { group: number; rank: number } {
  const clothing = MERCH_SIZE_ORDER.indexOf(value.toUpperCase() as (typeof MERCH_SIZE_ORDER)[number]);
  if (clothing >= 0) {
    return { group: 0, rank: clothing };
  }
  if (value.toUpperCase() === "UNI") {
    return { group: 1, rank: 0 };
  }
  const volume = parseMerchVolumeMl(value);
  if (volume != null) {
    return { group: 2, rank: volume };
  }
  return { group: 3, rank: 0 };
}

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
  const rankA = merchSizeRank(a);
  const rankB = merchSizeRank(b);
  if (rankA.group !== rankB.group) {
    return rankA.group - rankB.group;
  }
  if (rankA.group !== 3 && rankA.rank !== rankB.rank) {
    return rankA.rank - rankB.rank;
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

export function requireFilledMerchLabel(value: unknown): string | null {
  return normalizeOptionalLabel(value);
}
