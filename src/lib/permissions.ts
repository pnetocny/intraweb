export const GROUP_CATEGORIES = ["position", "division", "location"] as const;

export type GroupCategory = (typeof GROUP_CATEGORIES)[number];

export type Role = "ADMIN" | "EDITOR" | "USER";

export type EditorAction =
  | "canView"
  | "canCreate"
  | "canEdit"
  | "canPublish"
  | "canDelete"
  | "canManage"
  | "canMarkMandatory"
  | "canViewReceipts";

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
    canMarkMandatory?: boolean;
    canViewReceipts?: boolean;
  }>;
};

export type ContentAccessInput = {
  user: AccessUser | null | undefined;
  targetGroups: AccessGroup[];
  moduleEnabled: boolean;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  view: "reader" | "adminPreview";
  moduleKey: string;
  allowArchived?: boolean;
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

  const statusAllowed = status === "PUBLISHED" || (input.allowArchived === true && status === "ARCHIVED");
  if (!statusAllowed) {
    return "DENY";
  }

  for (const category of GROUP_CATEGORIES) {
    const targets = targetGroups.filter((group) => group.category === category && group.isActive !== false);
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

export function canMarkMandatoryArticle(user: AccessUser | null | undefined): boolean {
  return hasEditorPermission(user, "news", "canPublish") || hasEditorPermission(user, "news", "canMarkMandatory");
}

export function canManageCategories(user: AccessUser | null | undefined): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  return (
    hasEditorPermission(user, "news", "canManage") ||
    hasEditorPermission(user, "documents", "canManage") ||
    hasEditorPermission(user, "pages", "canManage")
  );
}

export function canViewManagedTags(user: AccessUser | null | undefined): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  if (user.role !== "EDITOR") {
    return false;
  }
  return Boolean(
    user.editorPermissions?.some(
      (permission) => permission.canView || permission.canCreate || permission.canEdit || permission.canManage,
    ),
  );
}

export function canCreateManagedTag(user: AccessUser | null | undefined): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  return (
    hasEditorPermission(user, "news", "canCreate") ||
    hasEditorPermission(user, "news", "canEdit") ||
    hasEditorPermission(user, "documents", "canCreate") ||
    hasEditorPermission(user, "documents", "canEdit") ||
    hasEditorPermission(user, "pages", "canCreate") ||
    hasEditorPermission(user, "pages", "canEdit")
  );
}

export function canImportPages(user: AccessUser | null | undefined): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  return (
    hasEditorPermission(user, "pages", "canCreate") ||
    hasEditorPermission(user, "pages", "canEdit")
  );
}

export function canImportNews(user: AccessUser | null | undefined, newsModuleEnabled = true): boolean {
  if (!newsModuleEnabled || !user || user.isActive !== true) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  return (
    hasEditorPermission(user, "news", "canCreate") ||
    hasEditorPermission(user, "news", "canEdit")
  );
}

export function canAccessContentImport(
  user: AccessUser | null | undefined,
  newsModuleEnabled: boolean,
): boolean {
  return canImportPages(user) || canImportNews(user, newsModuleEnabled);
}

export function canCreateImportedPage(user: AccessUser | null | undefined): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  return user.role === "ADMIN" || hasEditorPermission(user, "pages", "canCreate");
}

export function canEditImportedPage(user: AccessUser | null | undefined): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  return user.role === "ADMIN" || hasEditorPermission(user, "pages", "canEdit");
}

export function canPublishImportedPage(user: AccessUser | null | undefined): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  return user.role === "ADMIN" || hasEditorPermission(user, "pages", "canPublish");
}

export function canCreateImportedArticle(
  user: AccessUser | null | undefined,
  newsModuleEnabled: boolean,
): boolean {
  if (!newsModuleEnabled || !user || user.isActive !== true) {
    return false;
  }
  return user.role === "ADMIN" || hasEditorPermission(user, "news", "canCreate");
}

export function canCreateImportedDocument(
  user: AccessUser | null | undefined,
  documentsModuleEnabled: boolean,
): boolean {
  if (!documentsModuleEnabled || !user || user.isActive !== true) {
    return false;
  }
  return user.role === "ADMIN" || hasEditorPermission(user, "documents", "canCreate");
}

export function canManageAllMandatoryReads(user: AccessUser | null | undefined): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  return (
    hasEditorPermission(user, "news", "canManage") || hasEditorPermission(user, "news", "canViewReceipts")
  );
}

export function canViewMandatoryReadArticle(
  user: AccessUser | null | undefined,
  article: { authorId: string },
): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  if (canManageAllMandatoryReads(user)) {
    return true;
  }
  return user.role === "EDITOR" && article.authorId === user.id;
}

export function canOpenMandatoryReadOverview(
  user: AccessUser | null | undefined,
  authoredPublishedMandatory: boolean,
): boolean {
  if (!user || user.isActive !== true) {
    return false;
  }
  if (canManageAllMandatoryReads(user)) {
    return true;
  }
  return user.role === "EDITOR" && authoredPublishedMandatory;
}

export function canViewMandatoryReadReport(user: AccessUser | null | undefined): boolean {
  return canManageAllMandatoryReads(user);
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
