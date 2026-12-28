import type { NextAuthConfig } from "next-auth";

export type GroupClaim = {
  category: "position" | "division" | "location";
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
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

export function mapAdfsGroups(claimValues: string[]): GroupClaim[] {
  const map = parseGroupMap();
  const groups: GroupClaim[] = [];

  for (const value of claimValues) {
    const mapped = map[value];
    if (!mapped) {
      continue;
    }
    const [category, code] = mapped.split(":");
    if (
      (category === "position" || category === "division" || category === "location") &&
      code
    ) {
      groups.push({ category, code });
    }
  }

  return groups;
}

export const adfsAdapter: AdfsAdapter = {
  getAuthConfig() {
    const issuer = process.env.ADFS_ISSUER;
    const clientId = process.env.ADFS_CLIENT_ID;
    const clientSecret = process.env.ADFS_CLIENT_SECRET;

    if (!issuer || !clientId || !clientSecret) {
      return { providers: [] };
    }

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
    const email = typeof oidcProfile.email === "string" ? oidcProfile.email : "";
    const name =
      typeof oidcProfile.name === "string"
        ? oidcProfile.name
        : typeof oidcProfile.preferred_username === "string"
          ? oidcProfile.preferred_username
          : email;
    const adObjectId =
      typeof oidcProfile.oid === "string"
        ? oidcProfile.oid
        : typeof oidcProfile.sub === "string"
          ? oidcProfile.sub
          : null;

    const claimName = process.env.ADFS_GROUPS_CLAIM ?? "groups";
    const rawGroups = oidcProfile[claimName];
    const claimValues = Array.isArray(rawGroups)
      ? rawGroups.filter((item): item is string => typeof item === "string")
      : typeof rawGroups === "string"
        ? [rawGroups]
        : [];

    return {
      email,
      name,
      adObjectId,
      groups: mapAdfsGroups(claimValues),
    };
  },

  async syncGroups() {
    // Mapování skupin z ADFS se dokončí ve Fázi 4. Neznámá skupina se nepřidá.
  },
};
