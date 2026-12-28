import type { AccessGroup, AccessUser } from "@/lib/permissions";

export const TEST_USERS: Record<"T1" | "T2" | "T3" | "T4" | "T5", AccessUser> = {
  T1: {
    id: "t1",
    role: "USER",
    isActive: true,
    groups: [
      { category: "position", code: "TEAM_LEADER" },
      { category: "division", code: "DID" },
      { category: "location", code: "ZLIN" },
    ],
  },
  T2: {
    id: "t2",
    role: "USER",
    isActive: true,
    groups: [
      { category: "position", code: "EMPLOYEE" },
      { category: "division", code: "EPA" },
      { category: "location", code: "OSTRAVA" },
    ],
  },
  T3: {
    id: "t3",
    role: "USER",
    isActive: true,
    groups: [
      { category: "position", code: "EMPLOYEE" },
      { category: "division", code: "DID" },
      { category: "location", code: "BRNO" },
    ],
  },
  T4: {
    id: "t4",
    role: "EDITOR",
    isActive: true,
    groups: [
      { category: "position", code: "TEAM_LEADER" },
      { category: "division", code: "GS" },
      { category: "location", code: "ZLIN" },
    ],
    editorPermissions: [
      {
        moduleKey: "news",
        canView: true,
        canCreate: true,
        canEdit: true,
        canPublish: false,
        canDelete: false,
        canManage: false,
      },
    ],
  },
  T5: {
    id: "t5",
    role: "ADMIN",
    isActive: true,
    groups: [
      { category: "position", code: "EMPLOYEE" },
      { category: "division", code: "GS" },
      { category: "location", code: "ZLIN" },
    ],
  },
};

export const TEST_CONTENT: Record<
  "C0" | "C1" | "C2" | "C3" | "C4" | "C5" | "C6" | "C7" | "C8",
  AccessGroup[]
> = {
  C0: [],
  C1: [{ category: "position", code: "TEAM_LEADER" }],
  C2: [{ category: "division", code: "DID" }],
  C3: [{ category: "location", code: "ZLIN" }],
  C4: [
    { category: "division", code: "DID" },
    { category: "location", code: "ZLIN" },
  ],
  C5: [
    { category: "division", code: "DID" },
    { category: "division", code: "EPA" },
  ],
  C6: [
    { category: "position", code: "EMPLOYEE" },
    { category: "division", code: "EPA" },
  ],
  C7: [
    { category: "location", code: "OSTRAVA" },
    { category: "location", code: "BRNO" },
  ],
  C8: [{ category: "division", code: "GS" }],
};

export const EXPECTED_READER_ACCESS: Record<
  keyof typeof TEST_CONTENT,
  Record<"T1" | "T2" | "T3", "ALLOW" | "DENY">
> = {
  C0: { T1: "ALLOW", T2: "ALLOW", T3: "ALLOW" },
  C1: { T1: "ALLOW", T2: "DENY", T3: "DENY" },
  C2: { T1: "ALLOW", T2: "DENY", T3: "ALLOW" },
  C3: { T1: "ALLOW", T2: "DENY", T3: "DENY" },
  C4: { T1: "ALLOW", T2: "DENY", T3: "DENY" },
  C5: { T1: "ALLOW", T2: "ALLOW", T3: "ALLOW" },
  C6: { T1: "DENY", T2: "ALLOW", T3: "DENY" },
  C7: { T1: "DENY", T2: "ALLOW", T3: "ALLOW" },
  C8: { T1: "DENY", T2: "DENY", T3: "DENY" },
};
