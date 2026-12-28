export const GROUP_CATEGORIES = ["position", "division", "location"] as const;

export type GroupCategory = (typeof GROUP_CATEGORIES)[number];

export type Role = "ADMIN" | "EDITOR" | "USER";

export type EditorAction =
  | "canView"
  | "canCreate"
  | "canEdit"
  | "canPublish"
  | "canDelete"
  | "canManage";

export type AccessGroup = {
  category: GroupCategory;
  code: string;
  isActive?: boolean;
};

export type AccessUser = {
  id: string;
  role: Role;
  isActive: boolean;
  groups: AccessGroup[];
  editorPermissions?: Array<{
    moduleKey: string;
    canView: boolean;
    canCreate: boolean;
    canEdit: boolean;
    canPublish: boolean;
    canDelete: boolean;
    canManage: boolean;
  }>;
};

export type ContentAccessInput = {
  user: AccessUser | null | undefined;
  targetGroups: AccessGroup[];
  moduleEnabled: boolean;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  view: "reader" | "adminPreview";
  moduleKey: string;
};

export type ContentAccessResult = "ALLOW" | "ALLOW_ADMIN_PREVIEW" | "DENY";

function activeCodes(groups: AccessGroup[], category: GroupCategory): Set<string> {
  return new Set(
    groups
      .filter((group) => group.category === category && group.isActive !== false)
      .map((group) => group.code),
  );
}

export function canAccessContent(input: ContentAccessInput): ContentAccessResult {
  const { user, targetGroups, moduleEnabled, status, view, moduleKey } = input;

  if (!user || user.isActive !== true) {
    return "DENY";
  }

  if (!moduleEnabled) {
    return "DENY";
  }

  if (view === "adminPreview") {
    if (user.role === "ADMIN") {
      return "ALLOW_ADMIN_PREVIEW";
    }
    if (user.role === "EDITOR" && hasEditorPermission(user, moduleKey, "canView")) {
      return "ALLOW_ADMIN_PREVIEW";
    }
    return "DENY";
  }

  if (status !== "PUBLISHED") {
    return "DENY";
  }

  for (const category of GROUP_CATEGORIES) {
    const targets = targetGroups.filter((group) => group.category === category);
    if (targets.length === 0) {
      continue;
    }
    const userCodes = activeCodes(user.groups, category);
    const matched = targets.some((target) => userCodes.has(target.code));
    if (!matched) {
      return "DENY";
    }
  }

  return "ALLOW";
}

export function isAllowed(result: ContentAccessResult): boolean {
  return result === "ALLOW" || result === "ALLOW_ADMIN_PREVIEW";
}

export function hasEditorPermission(
  user: AccessUser | null | undefined,
  moduleKey: string,
  action: EditorAction,
): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  if (user.role !== "EDITOR") {
    return false;
  }
  const row = user.editorPermissions?.find((permission) => permission.moduleKey === moduleKey);
  if (!row) {
    return false;
  }
  return row[action] === true;
}

export function canPublishArticle(user: AccessUser | null | undefined, moduleKey = "news"): boolean {
  return hasEditorPermission(user, moduleKey, "canPublish");
}

export type MerchOrderConsentInput = {
  actorUserId: string | null | undefined;
  orderUserId: string;
  cashTopUpCzk: number;
  payrollDeductionConsent: boolean;
};

export function validateMerchPayrollConsent(input: MerchOrderConsentInput): {
  ok: boolean;
  issue?: string;
} {
  if (!input.actorUserId) {
    return { ok: false, issue: "unauthenticated" };
  }
  if (input.actorUserId !== input.orderUserId) {
    return { ok: false, issue: "consent_on_behalf_forbidden" };
  }
  if (input.cashTopUpCzk > 0 && input.payrollDeductionConsent !== true) {
    return { ok: false, issue: "payroll_consent_required" };
  }
  return { ok: true };
}

export type RagChunkCandidate = {
  chunkId: string;
  moduleKey: string;
  moduleEnabled: boolean;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  targetGroups: AccessGroup[];
};

export function filterRagChunks(user: AccessUser | null | undefined, chunks: RagChunkCandidate[]): RagChunkCandidate[] {
  return chunks.filter((chunk) => {
    const result = canAccessContent({
      user,
      targetGroups: chunk.targetGroups,
      moduleEnabled: chunk.moduleEnabled,
      status: chunk.status,
      view: "reader",
      moduleKey: chunk.moduleKey,
    });
    return result === "ALLOW";
  });
}
