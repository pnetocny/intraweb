export const DEV_IDENTITIES = [
  {
    key: "T1",
    email: "t1@intraweb.local",
    name: "T1 TL DID Zlín, Za Dvorem",
    role: "USER",
    position: "TEAM_LEADER",
    division: "DID",
    location: "ZLIN_ZA_DVOREM",
  },
  {
    key: "T2",
    email: "t2@intraweb.local",
    name: "T2 Zaměstnanec EPA Ostrava, Skelet",
    role: "USER",
    position: "EMPLOYEE",
    division: "EPA",
    location: "OSTRAVA_SKELET",
  },
  {
    key: "T3",
    email: "t3@intraweb.local",
    name: "T3 Zaměstnanec DID Brno, FIMU",
    role: "USER",
    position: "EMPLOYEE",
    division: "DID",
    location: "BRNO_FIMU",
  },
  {
    key: "T4",
    email: "t4@intraweb.local",
    name: "T4 Editor GS Zlín, Zámecká",
    role: "EDITOR",
    position: "TEAM_LEADER",
    division: "GS",
    location: "ZLIN_ZAMECKA",
  },
  {
    key: "T5",
    email: "t5@intraweb.local",
    name: "T5 Admin GS Zlín, TIC",
    role: "ADMIN",
    position: "EMPLOYEE",
    division: "GS",
    location: "ZLIN_TIC",
  },
] as const;

export type DevIdentityKey = (typeof DEV_IDENTITIES)[number]["key"];

export function getDevIdentity(key: string) {
  return DEV_IDENTITIES.find((identity) => identity.key === key);
}
