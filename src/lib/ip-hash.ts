import { createHash } from "node:crypto";

export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) {
    return null;
  }
  const salt = process.env.AUTH_SECRET ?? "intraweb-ip-hash";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

export function readClientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  return realIp || null;
}
