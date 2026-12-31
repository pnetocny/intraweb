import { GeminiConfigError } from "@/lib/adapters/gemini/types";
import { sanitizeIntegrationText } from "@/lib/adapters/sanitize";

function extractErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== "object") {
    return null;
  }
  const candidate = error as Record<string, unknown>;
  for (const key of ["status", "statusCode", "code"] as const) {
    const val = candidate[key];
    if (typeof val === "number" && Number.isInteger(val) && val >= 100 && val < 600) {
      return val;
    }
  }
  if (candidate.error && typeof candidate.error === "object") {
    return extractErrorStatus(candidate.error);
  }
  if (candidate.cause && typeof candidate.cause === "object") {
    return extractErrorStatus(candidate.cause);
  }
  return null;
}

function extractRawErrorText(error: unknown): string {
  if (typeof error === "string") {
    return error;
  }
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  if (error && typeof error === "object") {
    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }
  return "";
}

function mentionsBillingOrCredit(lower: string): boolean {
  return (
    lower.includes("prepayment") ||
    lower.includes("prepaid") ||
    lower.includes("credit") ||
    lower.includes("billing") ||
    lower.includes("insufficient") ||
    lower.includes("payment") ||
    lower.includes("balance")
  );
}

/**
 * Určí, zda jde o přechodnou chybu Gemini API vhodnou pro 1× retry (429 rate-limit, 5xx, timeout).
 * Neopakuje 401/403 (špatný klíč), 402 (vyčerpaný kredit/fakturace) ani 400 (špatný vstup).
 */
export function isTransientGeminiError(error: unknown): boolean {
  const raw = extractRawErrorText(error);
  const lower = raw.toLowerCase();
  const status = extractErrorStatus(error);

  if (status === 400 || status === 401 || status === 402 || status === 403 || status === 404) {
    return false;
  }
  if (mentionsBillingOrCredit(lower)) {
    return false;
  }
  if (status === 429 || (status !== null && status >= 500 && status <= 599)) {
    return true;
  }
  return (
    lower.includes("429") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("resource_exhausted") ||
    lower.includes("unavailable") ||
    lower.includes("deadline_exceeded") ||
    lower.includes("aborterror") ||
    lower.includes("timeouterror") ||
    lower.includes("timed out") ||
    lower.includes("etimedout") ||
    lower.includes("econnreset") ||
    lower.includes("fetch failed")
  );
}

/**
 * Přeloží chybu z Gemini API do krátké, čisté české zprávy bez syrového JSONu, stacků, URL nebo tajemství.
 */
export function formatGeminiErrorCzech(
  error: unknown,
  options?: { timeoutMessage?: string },
): string {
  const raw = extractRawErrorText(error);
  const lower = raw.toLowerCase();
  const status = extractErrorStatus(error);

  if (
    error instanceof GeminiConfigError &&
    (raw.includes("GEMINI_MODE") ||
      raw.includes("GEMINI_API_KEY") ||
      raw.includes("GEMINI_CHAT_MODEL") ||
      raw.includes("GEMINI_EMBEDDING_MODEL") ||
      raw.includes("Vertex AI") ||
      raw.includes("Vyčerpaný ") ||
      raw.includes("Překročen limit") ||
      raw.includes("Požadavek na Gemini API") ||
      raw.includes("Nastavený model Gemini API") ||
      raw.includes("API klíč Gemini") ||
      raw.includes("Odpověď z Gemini") ||
      raw.includes("Struktura odpovědi z Gemini") ||
      raw.includes("Gemini nevrátil") ||
      raw.includes("Gemini embedding") ||
      raw.includes("Gemini chat"))
  ) {
    return sanitizeIntegrationText(error.message);
  }

  if (
    lower.includes("aborterror") ||
    lower.includes("timeouterror") ||
    lower.includes("timed out") ||
    lower.includes("etimedout") ||
    lower.includes("deadline_exceeded") ||
    lower.includes("timeout") ||
    lower.includes("aborted")
  ) {
    return (
      options?.timeoutMessage ??
      "Požadavek na Gemini API překročil časový limit (GEMINI_TIMEOUT_MS). Zkuste to prosím znovu."
    );
  }

  if (
    status === 402 ||
    /\b402\b/.test(lower) ||
    ((lower.includes("resource_exhausted") || status === 429) && mentionsBillingOrCredit(lower))
  ) {
    return "Vyčerpaný předplacený kredit Gemini API — zkontrolujte fakturaci v Google AI Studio.";
  }

  if (
    status === 429 ||
    /\b429\b/.test(lower) ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("quota")
  ) {
    return "Překročen limit dotazů Gemini API (rate limit / kvóta). Chvíli počkejte a zkuste to znovu.";
  }

  if (
    status === 401 ||
    status === 403 ||
    /\b401\b/.test(lower) ||
    /\b403\b/.test(lower) ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated")
  ) {
    return "API klíč Gemini byl odmítnut nebo nemá oprávnění.";
  }

  if (status === 404 || /\b404\b/.test(lower) || lower.includes("not_found")) {
    return "Nastavený model Gemini API nebyl nalezen — zkontrolujte GEMINI_CHAT_MODEL a GEMINI_EMBEDDING_MODEL.";
  }

  return "Komunikace s Gemini API selhala. Zkuste to prosím znovu, nebo zkontrolujte nastavení integrace.";
}
