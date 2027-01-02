import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { prisma } from "@/lib/db";
import { consumeAnalyticsRateLimit } from "@/features/analytics/analytics-rate-limit";
import {
  AnalyticsEventPayloadSchema,
  clampDurationSeconds,
  hashAnalyticsSession,
  isExcludedAnalyticsPath,
  normalizeInternalPath,
  sanitizeAnalyticsLabel,
} from "@/features/analytics/analytics-sanitize";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const allowed = await consumeAnalyticsRateLimit(user.id);
  if (!allowed) {
    return apiError("RATE_LIMITED", {
      message: "Příliš mnoho analytických událostí v krátkém čase.",
    });
  }

  const body = await readJsonBody(req);
  if (body instanceof Response) {
    return body;
  }

  const parsed = AnalyticsEventPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("VALIDATION_ERROR", {
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join(".") || "body",
        issue: issue.message,
      })),
    });
  }

  const data = parsed.data;
  const normalizedPath = normalizeInternalPath(data.path);
  if (!normalizedPath) {
    return apiError("VALIDATION_ERROR", {
      message: "Cesta musí být platná interní cesta začínající lomítkem.",
      details: [{ field: "path", issue: "invalid_internal_path" }],
    });
  }

  let normalizedReferrer: string | null = null;
  if (data.referrerPath) {
    const candidate = normalizeInternalPath(data.referrerPath);
    if (!candidate) {
      return apiError("VALIDATION_ERROR", {
        message: "Předchozí cesta musí být platná interní cesta začínající lomítkem.",
        details: [{ field: "referrerPath", issue: "invalid_internal_path" }],
      });
    }
    if (!isExcludedAnalyticsPath(candidate)) {
      normalizedReferrer = candidate;
    }
  }

  // Samotnou stránku statistik ani /api/* neevidujeme jako návštěvnost portálu.
  if (isExcludedAnalyticsPath(normalizedPath)) {
    return apiSuccess({ data: { recorded: false } }, { cacheControl: NO_STORE_CACHE });
  }

  // Pro CHAT_QUERY z klienta nikdy neukládáme text zprávy, pouze neutrální stav.
  const sanitizedLabel =
    data.eventType === "CHAT_QUERY"
      ? data.targetLabel === "ok" ||
        data.targetLabel === "pii_blocked" ||
        data.targetLabel === "rate_limited" ||
        data.targetLabel === "error"
        ? data.targetLabel
        : "ok"
      : sanitizeAnalyticsLabel(data.targetLabel, {
          lowercase: data.eventType === "SEARCH",
        });

  const sessionHash = hashAnalyticsSession(data.sessionId ?? `usr:${user.id}`);
  const durationSeconds =
    data.eventType === "PAGE_LEAVE" ? clampDurationSeconds(data.durationSeconds) : null;
  const resultCount =
    data.eventType === "SEARCH" && typeof data.resultCount === "number"
      ? Math.max(0, Math.round(data.resultCount))
      : null;

  const created = await prisma.analyticsEvent.create({
    data: {
      eventType: data.eventType,
      sessionHash,
      userId: user.id,
      path: normalizedPath,
      referrerPath: normalizedReferrer,
      targetLabel: sanitizedLabel,
      targetType: data.targetType ?? null,
      durationSeconds,
      resultCount,
      deviceType: data.deviceType ?? null,
    },
    select: {
      id: true,
      eventType: true,
      path: true,
      durationSeconds: true,
      targetLabel: true,
    },
  });

  return apiSuccess({ data: { recorded: true, event: created } }, { status: 201, cacheControl: NO_STORE_CACHE });
}
