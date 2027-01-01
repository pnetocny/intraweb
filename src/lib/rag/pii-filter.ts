export type HardBlockedPiiReason = "birth_number" | "payment_card" | "secret";

export type HardBlockedPiiHit = {
  blocked: true;
  reason: HardBlockedPiiReason;
  message: string;
};

export type HardBlockedPiiResult = HardBlockedPiiHit | { blocked: false };

export type PiiPlaceholderKind = "UCET" | "EMAIL" | "TELEFON" | "DATUM_NAROZENI";

export class ChatPiiBlockedError extends Error {
  readonly reason: HardBlockedPiiReason;

  constructor(reason: HardBlockedPiiReason, message: string) {
    super(message);
    this.name = "ChatPiiBlockedError";
    this.reason = reason;
  }
}

const HARD_BLOCK_MESSAGES: Record<HardBlockedPiiReason, string> = {
  birth_number:
    "Zpráva pravděpodobně obsahuje rodné číslo. Z bezpečnostních důvodů nebyla odeslána AI — odstraň prosím tento údaj a zkus to znovu.",
  payment_card:
    "Zpráva pravděpodobně obsahuje číslo platební karty. Z bezpečnostních důvodů nebyla odeslána AI — odstraň prosím tento údaj a zkus to znovu.",
  secret:
    "Zpráva pravděpodobně obsahuje heslo, API klíč nebo přístupový token. Z bezpečnostních důvodů nebyla odeslána AI — odstraň prosím tento údaj a zkus to znovu.",
};

// Známé 4místné kódy českých bank v rozsahu 19xx/20xx, aby se směrnice typu 12/2025 nemaskovaly jako účet.
const KNOWN_YEAR_LIKE_BANK_CODES = new Set(["2010", "2020", "2060", "2070"]);

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

/**
 * Ověří platnost českého rodného čísla (YYMMDD/XXXX, YYMMDD/XXX pro <1954 nebo YYMMDDXXXX).
 * Kontroluje kalendářní měsíc (včetně +50 ženy, +20/+70 od 2004), den v měsíci a dělitelnost 11 u 10místných.
 */
export function isValidCzechBirthNumber(raw: string): boolean {
  const trimmed = raw.trim();
  const match = /^(\d{2})(\d{2})(\d{2})(\/)?(\d{3,4})$/.exec(trimmed);
  if (!match) {
    return false;
  }
  const yy = Number(match[1]);
  const rawMonth = Number(match[2]);
  const dd = Number(match[3]);
  const hasSlash = Boolean(match[4]);
  const suffix = match[5]!;

  // Bez lomítka uznáváme výhradně 10místné rodné číslo.
  if (!hasSlash && suffix.length !== 4) {
    return false;
  }

  let month: number;
  if (rawMonth >= 1 && rawMonth <= 12) {
    month = rawMonth;
  } else if (rawMonth >= 21 && rawMonth <= 32) {
    month = rawMonth - 20;
  } else if (rawMonth >= 51 && rawMonth <= 62) {
    month = rawMonth - 50;
  } else if (rawMonth >= 71 && rawMonth <= 82) {
    month = rawMonth - 70;
  } else {
    return false;
  }

  if (suffix.length === 3) {
    // 9místná RČ se vydávala jen do konce roku 1953 (a v běžném textu jen s lomítkem).
    if (!hasSlash || yy > 53) {
      return false;
    }
    const year = 1900 + yy;
    return dd >= 1 && dd <= daysInMonth(year, month);
  }

  // 10místné rodné číslo: roky 1954–2053
  const year = yy < 54 ? 2000 + yy : 1900 + yy;
  if (dd < 1 || dd > daysInMonth(year, month)) {
    return false;
  }

  const digits = `${match[1]}${match[2]}${match[3]}${suffix}`;
  const numeric = Number(digits);
  return Number.isSafeInteger(numeric) && numeric % 11 === 0;
}

/**
 * Luhnův algoritmus pro ověření čísla platební karty (13–19 číslic).
 */
export function passesLuhnCheck(digitsOnly: string): boolean {
  if (!/^\d{13,19}$/.test(digitsOnly)) {
    return false;
  }
  if (/^0+$/.test(digitsOnly)) {
    return false;
  }
  let sum = 0;
  let shouldDouble = false;
  for (let index = digitsOnly.length - 1; index >= 0; index -= 1) {
    let digit = digitsOnly.charCodeAt(index) - 48;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

/**
 * Platební karty dle ISO/IEC 7812 (Visa 4, Mastercard 5/2, Amex/Diners/JCB 3, Discover/Maestro/UnionPay 6)
 * začínají číslicí 2–6 (tím se eliminují falešné shody s 13místnými Unix timestampy 17… a EAN kódy).
 */
export function isLikelyPaymentCardNumber(digitsOnly: string): boolean {
  return /^[2-6]\d{12,18}$/.test(digitsOnly) && passesLuhnCheck(digitsOnly);
}

const SECRET_PATTERNS: RegExp[] = [
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /(?<![A-Za-z0-9._-])AQ\.[0-9A-Za-z._-]{16,}/,
  /\bsk-(?:proj-|live-|test-)?[0-9A-Za-z_-]{16,}\b/,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/,
  /(?:^|[\s,;(["'])(?:heslo|password|passwd|pwd)\s*[:=]\s*[^\s,;)\]"']{4,}/i,
];

// Rodné číslo s lomítkem (YYMMDD/XXX nebo YYMMDD/XXXX) nebo 10místné bez lomítka (YYMMDDXXXX).
const BIRTH_NUMBER_CANDIDATE_RE =
  /(?<![A-Za-z0-9/-])(?<!\d\.)(\d{6}\/\d{3,4}|\d{10})(?![A-Za-z0-9/-])(?!\.\d)/g;

// Číslo platební karty: 13–19 číslic oddělených volitelně mezerou nebo pomlčkou.
const PAYMENT_CARD_CANDIDATE_RE =
  /(?<![A-Za-z0-9/])(?:\d[\s-]?){12,18}\d(?![A-Za-z0-9/])/g;

// IBAN a mezinárodní telefon 00420... pro detekci překryvu u karet (aby nespustily falešnou kartu).
const IBAN_CANDIDATE_RE = /(?<![A-Za-z0-9])CZ\d{2}(?:\s?\d{4}){5}(?![A-Za-z0-9])/gi;
const INTL_PHONE_ZERO_PREFIX_RE = /(?<![A-Za-z0-9+])00420(?:[\s-]?\d{3}){3}(?!\d)/g;

function findExcludedCardSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const match of text.matchAll(IBAN_CANDIDATE_RE)) {
    if (typeof match.index === "number") {
      spans.push([match.index, match.index + match[0].length]);
    }
  }
  for (const match of text.matchAll(INTL_PHONE_ZERO_PREFIX_RE)) {
    if (typeof match.index === "number") {
      spans.push([match.index, match.index + match[0].length]);
    }
  }
  return spans;
}

function overlapsSpan(start: number, end: number, spans: Array<[number, number]>): boolean {
  return spans.some(([s, e]) => start < e && end > s);
}

/**
 * Tvrdá blokace citlivých údajů (RČ, platební karty, API klíče/hesla/tokeny).
 * Nikdy neloguje ani nevrací nalezenou hodnotu — vrací jen kategorii a českou hlášku.
 */
export function detectHardBlockedPii(text: string): HardBlockedPiiResult {
  if (!text) {
    return { blocked: false };
  }

  for (const pattern of SECRET_PATTERNS) {
    if (pattern.test(text)) {
      return {
        blocked: true,
        reason: "secret",
        message: HARD_BLOCK_MESSAGES.secret,
      };
    }
  }

  const excludedSpans = findExcludedCardSpans(text);

  for (const match of text.matchAll(PAYMENT_CARD_CANDIDATE_RE)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const end = start + raw.length;
    if (overlapsSpan(start, end, excludedSpans)) {
      continue;
    }
    const digits = raw.replace(/[\s-]/g, "");
    if (isLikelyPaymentCardNumber(digits)) {
      return {
        blocked: true,
        reason: "payment_card",
        message: HARD_BLOCK_MESSAGES.payment_card,
      };
    }
  }

  for (const match of text.matchAll(BIRTH_NUMBER_CANDIDATE_RE)) {
    const candidate = match[1];
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (!candidate || overlapsSpan(start, end, excludedSpans)) {
      continue;
    }
    if (isValidCzechBirthNumber(candidate)) {
      return {
        blocked: true,
        reason: "birth_number",
        message: HARD_BLOCK_MESSAGES.birth_number,
      };
    }
  }

  return { blocked: false };
}

export function assertNoHardBlockedPii(texts: readonly string[]): void {
  for (const text of texts) {
    const result = detectHardBlockedPii(text);
    if (result.blocked) {
      throw new ChatPiiBlockedError(result.reason, result.message);
    }
  }
}

// Reverzibilní pseudonymizační vzory (pořadí je důležité — nejprve nejkonkrétnější)
const IBAN_MASK_RE = /(?<![A-Za-z0-9])CZ\d{2}(?:\s?\d{4}){5}(?![A-Za-z0-9])/gi;
const BANK_PREFIX_MASK_RE = /(?<![A-Za-z0-9/])\d{1,6}-\d{2,10}\/\d{4}(?![A-Za-z0-9/])/g;
const BANK_SIMPLE_MASK_RE = /(?<![A-Za-z0-9/-])(\d{2,10})\/(\d{4})(?![A-Za-z0-9/])/g;
const EMAIL_MASK_RE =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![A-Za-z0-9._%+-])/g;
const DOB_CONTEXT_MASK_RE =
  /((?<![\p{L}\p{N}])(?:dat(?:um|\.)?\s+narozen[ií]|narozen[aáíi]?|nar\.|dob)\s*[:\-]?\s*(?:dne\s+)?)(\d{1,2}\.\s*\d{1,2}\.\s*(?:19|20)\d{2})(?![\p{L}\p{N}])/giu;
const PHONE_INTL_MASK_RE = /(?<![A-Za-z0-9+])(?:\+420|00420)(?:[\s-]?\d{3}){3}(?!\d)/g;
const PHONE_LOCAL_GROUPED_MASK_RE = /(?<![A-Za-z0-9+/-])(?<!\d\.)(?:[2-9]\d{2})(?:[\s-]\d{3}){2}(?![\d/-])(?!\.\d)/g;
const PHONE_LOCAL_COMPACT_MASK_RE = /(?<![A-Za-z0-9+/-])(?<!\d\.)(?:[2-9]\d{8})(?![A-Za-z0-9/-])(?!\.\d)/g;

const PLACEHOLDER_RE = /\[(UCET|EMAIL|TELEFON|DATUM_NAROZENI)_(\d+)\]/g;

function looksLikeDocumentNumberRatherThanBankAccount(accountPart: string, bankCode: string): boolean {
  // Např. "12/2025", "05/2019", "14/2026" — krátké číslo před lomítkem + kalendářní rok místo kódu banky.
  if (accountPart.length <= 3 && /^(?:19\d\d|20\d\d)$/.test(bankCode) && !KNOWN_YEAR_LIKE_BANK_CODES.has(bankCode)) {
    return true;
  }
  return false;
}

export type PiiSession = {
  mask(text: string): string;
  unmask(text: string): string;
  maskedCount(): number;
};

/**
 * Vytvoří per-request relaci pro reverzibilní pseudonymizaci v RAM.
 * Mapovací tabulka se nikde neukládá ani neloguje a zaniká po dokončení požadavku.
 */
export function createPiiSession(): PiiSession {
  const valueToToken = new Map<string, string>();
  const tokenToValue = new Map<string, string>();
  const counters: Record<PiiPlaceholderKind, number> = {
    UCET: 0,
    EMAIL: 0,
    TELEFON: 0,
    DATUM_NAROZENI: 0,
  };

  function canonicalKey(kind: PiiPlaceholderKind, original: string): string {
    if (kind === "TELEFON") {
      const stripped = original.replace(/[\s().\u00a0-]/g, "");
      const digits = stripped.startsWith("+420")
        ? stripped.slice(4)
        : stripped.startsWith("00420")
          ? stripped.slice(5)
          : stripped;
      if (/^[2-9]\d{8}$/.test(digits)) {
        return `TELEFON:${digits}`;
      }
    }
    if (kind === "EMAIL") {
      return `EMAIL:${original.trim().toLowerCase()}`;
    }
    return `${kind}:${original}`;
  }

  function register(kind: PiiPlaceholderKind, original: string): string {
    const key = canonicalKey(kind, original);
    const existing = valueToToken.get(key);
    if (existing) {
      return existing;
    }
    counters[kind] += 1;
    const token = `[${kind}_${counters[kind]}]`;
    valueToToken.set(key, token);
    tokenToValue.set(token, original);
    return token;
  }

  function mask(text: string): string {
    if (!text) {
      return text;
    }

    let output = text;

    // 1. Bankovní účty / IBAN
    output = output.replace(IBAN_MASK_RE, (match) => register("UCET", match));
    output = output.replace(BANK_PREFIX_MASK_RE, (match) => register("UCET", match));
    output = output.replace(BANK_SIMPLE_MASK_RE, (match, accountPart: string, bankCode: string) => {
      if (looksLikeDocumentNumberRatherThanBankAccount(accountPart, bankCode)) {
        return match;
      }
      return register("UCET", match);
    });

    // 2. E-maily
    output = output.replace(EMAIL_MASK_RE, (match) => register("EMAIL", match));

    // 3. Datum narození pouze v kontextu (nar., narozen, narození, DOB)
    output = output.replace(DOB_CONTEXT_MASK_RE, (_full, prefix: string, dateValue: string) => {
      return `${prefix}${register("DATUM_NAROZENI", dateValue)}`;
    });

    // 4. Telefonní čísla (+420..., 9místné české formáty; krátké klapky zůstávají netknuté)
    output = output.replace(PHONE_INTL_MASK_RE, (match) => register("TELEFON", match));
    output = output.replace(PHONE_LOCAL_GROUPED_MASK_RE, (match) => register("TELEFON", match));
    output = output.replace(PHONE_LOCAL_COMPACT_MASK_RE, (match) => register("TELEFON", match));

    return output;
  }

  function unmask(text: string): string {
    if (!text || tokenToValue.size === 0) {
      return text;
    }
    return text.replace(PLACEHOLDER_RE, (token) => tokenToValue.get(token) ?? token);
  }

  return {
    mask,
    unmask,
    maskedCount: () => tokenToValue.size,
  };
}
