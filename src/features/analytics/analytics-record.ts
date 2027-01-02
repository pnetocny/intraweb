import { prisma } from "@/lib/db";
import {
  clampDurationSeconds,
  hashAnalyticsSession,
  isExcludedAnalyticsPath,
  normalizeInternalPath,
  sanitizeAnalyticsLabel,
  type AnalyticsDeviceType,
  type AnalyticsEventTypeValue,
  type AnalyticsTargetType,
} from "@/features/analytics/analytics-sanitize";

function detectDeviceTypeFromUserAgent(userAgent: string | null | undefined): AnalyticsDeviceType {
  if (!userAgent) {
    return "desktop";
  }
  const lower = userAgent.toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobi))/i.test(lower)) {
    return "tablet";
  }
  if (/mobile|iphone|ipod|android.*mobi|windows phone/i.test(lower)) {
    return "mobile";
  }
  return "desktop";
}

export async function recordServerAnalyticsEvent(input: {
  eventType: AnalyticsEventTypeValue;
  userId: string;
  path: string;
  referrerPath?: string | null;
  targetLabel?: string | null;
  targetType?: AnalyticsTargetType | null;
  durationSeconds?: number | null;
  resultCount?: number | null;
  deviceType?: AnalyticsDeviceType | null;
  req?: Request;
}): Promise<void> {
  try {
    const normalizedPath = normalizeInternalPath(input.path);
    if (!normalizedPath || isExcludedAnalyticsPath(normalizedPath)) {
      return;
    }

    const headerSession = input.req?.headers.get("x-analytics-session")?.trim();
    const sessionHash = hashAnalyticsSession(headerSession || `srv:${input.userId}`);
    const normalizedReferrer = input.referrerPath ? normalizeInternalPath(input.referrerPath) : null;
    const sanitizedLabel = sanitizeAnalyticsLabel(input.targetLabel, {
      lowercase: input.eventType === "SEARCH",
    });

    const deviceType =
      input.deviceType ??
      (input.req ? detectDeviceTypeFromUserAgent(input.req.headers.get("user-agent")) : null);

    await prisma.analyticsEvent.create({
      data: {
        eventType: input.eventType,
        sessionHash,
        userId: input.userId,
        path: normalizedPath,
        referrerPath:
          normalizedReferrer && !isExcludedAnalyticsPath(normalizedReferrer) ? normalizedReferrer : null,
        targetLabel: sanitizedLabel,
        targetType: input.targetType ?? null,
        durationSeconds:
          input.eventType === "PAGE_LEAVE" ? clampDurationSeconds(input.durationSeconds) : null,
        resultCount:
          input.eventType === "SEARCH" && typeof input.resultCount === "number"
            ? Math.max(0, Math.round(input.resultCount))
            : null,
        deviceType,
      },
    });
  } catch {
    // Analytika nikdy nesmí shodit hlavní byznys požadavek.
  }
}
