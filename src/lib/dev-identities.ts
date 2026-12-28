export const DEV_IDENTITIES = [
  {
    key: "T1",
    email: "t1@intraweb.local",
    name: "T1 Team Leader DID Zlín",
    role: "USER",
    position: "TEAM_LEADER",
    division: "DID",
    location: "ZLIN",
  },
  {
    key: "T2",
    email: "t2@intraweb.local",
    name: "T2 Employee EPA Ostrava",
    role: "USER",
    position: "EMPLOYEE",
    division: "EPA",
    location: "OSTRAVA",
  },
  {
    key: "T3",
    email: "t3@intraweb.local",
    name: "T3 Employee DID Brno",
    role: "USER",
    position: "EMPLOYEE",
    division: "DID",
    location: "BRNO",
  },
  {
    key: "T4",
    email: "t4@intraweb.local",
    name: "T4 Editor GS Zlín",
    role: "EDITOR",
    position: "TEAM_LEADER",
    division: "GS",
    location: "ZLIN",
  },
  {
    key: "T5",
    email: "t5@intraweb.local",
    name: "T5 Admin GS Zlín",
    role: "ADMIN",
    position: "EMPLOYEE",
    division: "GS",
    location: "ZLIN",
  },
] as const;

export type DevIdentityKey = (typeof DEV_IDENTITIES)[number]["key"];

export function getDevIdentity(key: string) {
  return DEV_IDENTITIES.find((identity) => identity.key === key);
}
