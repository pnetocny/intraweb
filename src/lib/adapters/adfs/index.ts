import type { NextAuthConfig } from "next-auth";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { sanitizeIntegrationError } from "@/lib/adapters/sanitize";
import { recordIntegrationError, recordIntegrationSuccess } from "@/lib/adapters/sync-state";
import type { GroupCategory } from "@/lib/permissions";

export type GroupClaim = {
  category: GroupCategory;
  code: string;
};

export type AdfsProfile = {
  email: string;
  name: string;
  adObjectId: string | null;
  groups: GroupClaim[];
};

export interface AdfsAdapter {
  getAuthConfig(): Pick<NextAuthConfig, "providers">;
  mapProfile(oidcProfile: Record<string, unknown>): AdfsProfile;
  syncGroups(userId: string, claims: GroupClaim[]): Promise<void>;
}

export class AdfsConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdfsConfigError";
  }
}

export function assertAdfsEnv(): {
  issuer: string;
  clientId: string;
  clientSecret: string;
} {
  const issuer = process.env.ADFS_ISSUER?.trim() ?? "";
  const clientId = process.env.ADFS_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.ADFS_CLIENT_SECRET?.trim() ?? "";
  if (!issuer || !clientId || !clientSecret) {
    throw new AdfsConfigError("AUTH_MODE=ADFS vyžaduje ADFS_ISSUER, ADFS_CLIENT_ID a ADFS_CLIENT_SECRET.");
  }
  return { issuer, clientId, clientSecret };
}

function parseGroupMap(): Record<string, string> {
  const raw = process.env.ADFS_GROUP_MAP_JSON;
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const map: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string") {
        map[key] = value;
      }
    }
    return map;
  } catch {
    return {};
  }
}

export function mapAdfsGroups(claimValues: string[]): GroupClaim[] {
  const map = parseGroupMap();
  const groups: GroupClaim[] = [];
  const seen = new Set<string>();

  for (const value of claimValues) {
    const mapped = map[value];
    if (!mapped) {
      continue;
    }
    const [category, code] = mapped.split(":");
    if ((category === "position" || category === "division" || category === "location") && code) {
      const key = `${category}:${code}`;
      if (!seen.has(key)) {
        seen.add(key);
        groups.push({ category, code });
      }
    }
  }

  return groups;
}

function readClaimValues(oidcProfile: Record<string, unknown>): string[] {
  const claimName = process.env.ADFS_GROUPS_CLAIM ?? "groups";
  const rawGroups = oidcProfile[claimName];
  if (Array.isArray(rawGroups)) {
    return rawGroups.filter((item): item is string => typeof item === "string");
  }
  if (typeof rawGroups === "string") {
    return [rawGroups];
  }
  return [];
}

export const adfsAdapter: AdfsAdapter = {
  getAuthConfig() {
    const { issuer, clientId, clientSecret } = assertAdfsEnv();
    return {
      providers: [
        {
          id: "adfs",
          name: "ADFS",
          type: "oidc",
          issuer,
          clientId,
          clientSecret,
        },
      ],
    };
  },

  mapProfile(oidcProfile) {
    const email = typeof oidcProfile.email === "string" ? oidcProfile.email.trim().toLowerCase() : "";
    if (!email) {
      throw new AdfsConfigError("ADFS profil neobsahuje e-mail. Přihlášení je zamítnuto.");
    }
    const name =
      typeof oidcProfile.name === "string" && oidcProfile.name.trim()
        ? oidcProfile.name.trim()
        : typeof oidcProfile.preferred_username === "string"
          ? oidcProfile.preferred_username
          : email;
    const objectClaim = process.env.ADFS_OBJECT_ID_CLAIM?.trim() || "oid";
    const adObjectId =
      typeof oidcProfile[objectClaim] === "string"
        ? oidcProfile[objectClaim]
        : typeof oidcProfile.oid === "string"
          ? oidcProfile.oid
          : typeof oidcProfile.sub === "string"
            ? oidcProfile.sub
            : null;

    return {
      email,
      name,
      adObjectId,
      groups: mapAdfsGroups(readClaimValues(oidcProfile)),
    };
  },

  async syncGroups(userId, claims) {
    const adGroups = await prisma.groupDefinition.findMany({
      where: { source: "AD", isActive: true },
    });
    const allowed = claims.filter((claim) =>
      adGroups.some((group) => group.category === claim.category && group.code === claim.code),
    );
    const ignored = claims.filter(
      (claim) => !allowed.some((item) => item.category === claim.category && item.code === claim.code),
    );

    const current = await prisma.userGroup.findMany({
      where: { userId },
      include: { group: true },
    });
    const localMemberships = current.filter((membership) => membership.group.source !== "AD");
    const nextAdIds = allowed
      .map((claim) => adGroups.find((group) => group.category === claim.category && group.code === claim.code)?.id)
      .filter((id): id is string => Boolean(id));

    await prisma.$transaction(async (tx) => {
      await tx.userGroup.deleteMany({
        where: {
          userId,
          group: { source: "AD" },
        },
      });
      for (const groupId of nextAdIds) {
        await tx.userGroup.create({
          data: { userId, groupId },
        });
      }
    });

    if (ignored.length > 0) {
      await writeAuditLog({
        actorId: userId,
        action: "ADFS_UNKNOWN_GROUP_IGNORED",
        entityType: "User",
        entityId: userId,
        payload: {
          ignored: ignored.map((claim) => `${claim.category}:${claim.code}`),
        },
      });
    }

    await recordIntegrationSuccess("adfs", userId);
    void localMemberships;
  },
};

export async function findUserForAdfsProfile(profile: AdfsProfile) {
  if (profile.adObjectId) {
    const byObjectId = await prisma.user.findUnique({
      where: { adObjectId: profile.adObjectId },
    });
    if (byObjectId) {
      return byObjectId;
    }
  }
  const byEmail = await prisma.user.findUnique({
    where: { email: profile.email },
  });
  if (!byEmail) {
    return null;
  }
  if (byEmail.adObjectId && profile.adObjectId && byEmail.adObjectId !== profile.adObjectId) {
    return null;
  }
  if (byEmail.adObjectId && !profile.adObjectId) {
    return null;
  }
  if (byEmail.adObjectId === null) {
    return byEmail;
  }
  return byEmail.adObjectId === profile.adObjectId ? byEmail : null;
}

export async function completeAdfsLogin(oidcProfile: Record<string, unknown>) {
  try {
    const profile = adfsAdapter.mapProfile(oidcProfile);
    const user = await findUserForAdfsProfile(profile);
    if (!user || user.isActive !== true) {
      await recordIntegrationError("adfs", "ADFS účet není spárovaný s aktivním uživatelem intrawebu.");
      return null;
    }
    if (profile.adObjectId && user.adObjectId === null) {
      await prisma.user.update({
        where: { id: user.id },
        data: { adObjectId: profile.adObjectId, lastLoginAt: new Date(), name: profile.name },
      });
    } else if (profile.adObjectId && user.adObjectId !== profile.adObjectId) {
      await recordIntegrationError("adfs", "ADFS e-mailové párování bylo zamítnuto, účet už má jiné adObjectId.");
      return null;
    } else {
      await prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });
    }
    await adfsAdapter.syncGroups(user.id, profile.groups);
    return user;
  } catch (error) {
    await recordIntegrationError("adfs", sanitizeIntegrationError(error));
    return null;
  }
}
