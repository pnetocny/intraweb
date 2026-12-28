import { getRedis } from "@/lib/redis";
import { RAG_CHAT_RATE_LIMIT, RAG_CHAT_RATE_WINDOW_SEC } from "@/lib/rag/limits";

const memoryHits = new Map<string, number[]>();

function prune(timestamps: number[], now: number): number[] {
  const windowStart = now - RAG_CHAT_RATE_WINDOW_SEC * 1000;
  return timestamps.filter((value) => value > windowStart);
}

function consumeMemory(userId: string): boolean {
  const now = Date.now();
  const next = prune(memoryHits.get(userId) ?? [], now);
  if (next.length >= RAG_CHAT_RATE_LIMIT) {
    memoryHits.set(userId, next);
    return false;
  }
  next.push(now);
  memoryHits.set(userId, next);
  return true;
}

export async function consumeChatRateLimit(userId: string): Promise<boolean> {
  const key = `intraweb:ratelimit:chat:${userId}`;
  try {
    const redis = await getRedis();
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, RAG_CHAT_RATE_WINDOW_SEC);
    }
    return count <= RAG_CHAT_RATE_LIMIT;
  } catch {
    return consumeMemory(userId);
  }
}

export function resetChatRateLimitMemory(): void {
  memoryHits.clear();
}
