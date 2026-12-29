import { decode } from "next-auth/jwt";
import { prisma } from "@/lib/db";
import { bearerRedisKey, getRedis, sessionRedisKey } from "@/lib/redis";
import type { AccessGroup, AccessUser, Role } from "@/lib/permissions";

export type CurrentUser = AccessUser & {
  email: string;
  name: string;
};

const SESSION_MAX_AGE_SEC = 60 * 60 * 8;

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

export function sessionCookieName(): string {
  return isProduction() ? "__Secure-authjs.session-token" : "authjs.session-token";
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) {
    return null;
  }
  const parts = header.split(";");
  for (const part of parts) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

function readBearerToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match?.[1]) {
    return null;
  }
  return match[1].trim();
}

async function loadCurrentUser(userId: string): Promise<CurrentUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      groups: {
        include: { group: true },
      },
      editorPermissions: true,
    },
  });

  if (!user || user.isActive !== true) {
    return null;
  }

  const groups: AccessGroup[] = user.groups
    .filter((membership) => membership.group.isActive)
    .map((membership) => ({
      category: membership.group.category,
      code: membership.group.code,
      isActive: membership.group.isActive,
    }));

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as Role,
    isActive: user.isActive,
    groups,
    editorPermissions: user.editorPermissions.map((permission) => ({
      moduleKey: permission.moduleKey,
      canView: permission.canView,
      canCreate: permission.canCreate,
      canEdit: permission.canEdit,
      canPublish: permission.canPublish,
      canDelete: permission.canDelete,
      canManage: permission.canManage,
      canMarkMandatory: permission.canMarkMandatory,
      canViewReceipts: permission.canViewReceipts,
    })),
  };
}

async function userIdFromBearer(token: string): Promise<string | null> {
  try {
    const redis = await getRedis();
    const userId = await redis.get(bearerRedisKey(token));
    return userId;
  } catch {
    return null;
  }
}

async function userIdFromSessionCookie(req: Request): Promise<string | null> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    return null;
  }

  const cookieName = sessionCookieName();
  const raw = readCookie(req, cookieName);
  if (!raw) {
    return null;
  }

  try {
    const payload = await decode({
      token: raw,
      secret,
      salt: cookieName,
    });
    const userId = typeof payload?.sub === "string" ? payload.sub : typeof payload?.id === "string" ? payload.id : null;
    const sessionId = typeof payload?.sid === "string" ? payload.sid : null;
    if (!userId || !sessionId) {
      return null;
    }

    const redis = await getRedis();
    const stored = await redis.get(sessionRedisKey(sessionId));
    if (stored !== userId) {
      return null;
    }
    return userId;
  } catch {
    return null;
  }
}

export async function getCurrentUser(req: Request): Promise<CurrentUser | null> {
  const bearer = readBearerToken(req);
  if (bearer) {
    const userId = await userIdFromBearer(bearer);
    if (!userId) {
      return null;
    }
    return loadCurrentUser(userId);
  }

  const userId = await userIdFromSessionCookie(req);
  if (!userId) {
    return null;
  }
  return loadCurrentUser(userId);
}

export async function createRedisSession(userId: string): Promise<string> {
  const sessionId = crypto.randomUUID();
  const redis = await getRedis();
  await redis.set(sessionRedisKey(sessionId), userId, { EX: SESSION_MAX_AGE_SEC });
  return sessionId;
}

export async function destroyRedisSession(sessionId: string): Promise<void> {
  try {
    const redis = await getRedis();
    await redis.del(sessionRedisKey(sessionId));
  } catch {
    // Odhlášení nesmí spadnout kvůli Redis; cookie stejně zmizí.
  }
}

export { SESSION_MAX_AGE_SEC };
