import { getRedis } from "@/lib/redis";

export const ANALYTICS_RATE_LIMIT = 120;
export const ANALYTICS_RATE_WINDOW_SEC = 60;

const memoryHits = new Map<string, number[]>();

function prune(timestamps: number[], now: number): number[] {
  const windowStart = now - ANALYTICS_RATE_WINDOW_SEC * 1000;
  return timestamps.filter((value) => value > windowStart);
}

function consumeMemory(userId: string): boolean {
  const now = Date.now();
  const next = prune(memoryHits.get(userId) ?? [], now);
  if (next.length >= ANALYTICS_RATE_LIMIT) {
    memoryHits.set(userId, next);
    return false;
  }
  next.push(now);
  memoryHits.set(userId, next);
  return true;
}

export async function consumeAnalyticsRateLimit(userId: string): Promise<boolean> {
  const key = `intraweb:ratelimit:analytics:${userId}`;
  try {
    const redis = await getRedis();
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, ANALYTICS_RATE_WINDOW_SEC);
    }
    return count <= ANALYTICS_RATE_LIMIT;
  } catch {
    return consumeMemory(userId);
  }
}

export function resetAnalyticsRateLimitMemory(): void {
  memoryHits.clear();
}
