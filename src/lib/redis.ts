import { createClient, type RedisClientType } from "redis";

const globalForRedis = globalThis as unknown as {
  redis?: RedisClientType;
  redisConnecting?: Promise<RedisClientType>;
};

function redisUrl(): string {
  const url = process.env.REDIS_URL;
  if (!url) {
    throw new Error("REDIS_URL není nastavená.");
  }
  return url;
}

export async function getRedis(): Promise<RedisClientType> {
  if (globalForRedis.redis?.isOpen) {
    return globalForRedis.redis;
  }

  if (!globalForRedis.redisConnecting) {
    const client: RedisClientType = createClient({ url: redisUrl() });
    client.on("error", () => {
      // Fail-closed volající zachytí chybu při příkazu.
    });
    globalForRedis.redisConnecting = client.connect().then(() => {
      globalForRedis.redis = client;
      return client;
    });
  }

  return globalForRedis.redisConnecting;
}

export async function pingRedis(): Promise<boolean> {
  try {
    const client = await getRedis();
    const pong = await client.ping();
    return pong === "PONG";
  } catch {
    return false;
  }
}

export function sessionRedisKey(sessionId: string): string {
  return `intraweb:session:${sessionId}`;
}

export function bearerRedisKey(token: string): string {
  return `intraweb:bearer:${token}`;
}
