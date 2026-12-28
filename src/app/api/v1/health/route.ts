import { pingDatabase } from "@/lib/db";
import { pingRedis } from "@/lib/redis";

export async function GET() {
  const [database, redis] = await Promise.all([pingDatabase(), pingRedis()]);
  const ok = database && redis;

  return Response.json(
    {
      status: ok ? "ok" : "degraded",
      database: database ? "ok" : "error",
      redis: redis ? "ok" : "error",
    },
    { status: ok ? 200 : 503 },
  );
}
