import { randomUUID } from "node:crypto";

export const API_ERROR_HTTP_STATUS = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  MODULE_DISABLED: 404,
  VALIDATION_ERROR: 422,
  CONFLICT: 409,
  OUT_OF_STOCK: 409,
  RATE_LIMITED: 429,
  INTEGRATION_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
} as const;

export type ApiErrorCode = keyof typeof API_ERROR_HTTP_STATUS;

export type ApiErrorDetail = {
  field: string;
  issue: string;
};

export type ApiErrorBody = {
  error: {
    code: ApiErrorCode;
    message: string;
    details: ApiErrorDetail[];
    requestId: string;
  };
};

const DEFAULT_MESSAGES: Record<ApiErrorCode, string> = {
  UNAUTHENTICATED: "Nejste přihlášeni.",
  FORBIDDEN: "K tomuto obsahu nemáte oprávnění.",
  NOT_FOUND: "Požadovaný záznam nebyl nalezen.",
  MODULE_DISABLED: "Požadovaný záznam nebyl nalezen.",
  VALIDATION_ERROR: "Zadané údaje nejsou platné.",
  CONFLICT: "Požadavek koliduje s aktuálním stavem.",
  OUT_OF_STOCK: "Vybraná varianta už není skladem.",
  RATE_LIMITED: "Příliš mnoho požadavků. Zkuste to později.",
  INTEGRATION_UNAVAILABLE: "Externí služba je dočasně nedostupná.",
  INTERNAL_ERROR: "Došlo k vnitřní chybě. Zkuste to znovu.",
};

export function createRequestId(): string {
  return randomUUID();
}

export function apiError(
  code: ApiErrorCode,
  options?: {
    message?: string;
    details?: ApiErrorDetail[];
    requestId?: string;
  },
): Response {
  const requestId = options?.requestId ?? createRequestId();
  const body: ApiErrorBody = {
    error: {
      code,
      message: options?.message ?? DEFAULT_MESSAGES[code],
      details: options?.details ?? [],
      requestId,
    },
  };

  return Response.json(body, {
    status: API_ERROR_HTTP_STATUS[code],
    headers: {
      "x-request-id": requestId,
    },
  });
}

export function apiSuccess<T>(
  data: T,
  init?: { status?: number; requestId?: string; cacheControl?: string },
): Response {
  const requestId = init?.requestId ?? createRequestId();
  return Response.json(data, {
    status: init?.status ?? 200,
    headers: {
      "x-request-id": requestId,
      ...(init?.cacheControl ? { "Cache-Control": init.cacheControl } : {}),
    },
  });
}

export const NO_STORE_CACHE = "private, no-store";
