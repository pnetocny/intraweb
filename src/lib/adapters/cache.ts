import { getRedis } from "@/lib/redis";

export async function readCacheJson<T>(key: string): Promise<T | null> {
  try {
    const redis = await getRedis();
    const raw = await redis.get(key);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function writeCacheJson(key: string, value: unknown, ttlSec: number): Promise<void> {
  try {
    const redis = await getRedis();
    await redis.set(key, JSON.stringify(value), { EX: Math.max(1, ttlSec) });
  } catch {
    // Cache je jen zrychlení; výpadek Redis nesmí shodit požadavek.
  }
}
