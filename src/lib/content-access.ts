import {
  canAccessContent,
  isAllowed,
  type AccessGroup,
  type AccessUser,
  type ContentAccessResult,
} from "@/lib/permissions";

export type ReadableContent = {
  id: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
};

export function evaluateContentAccess(input: {
  user: AccessUser | null | undefined;
  targetGroups: AccessGroup[];
  moduleEnabled: boolean;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  view: "reader" | "adminPreview";
  moduleKey: string;
}): ContentAccessResult {
  return canAccessContent(input);
}

export function filterReaderContent<T extends ReadableContent>(input: {
  user: AccessUser;
  items: T[];
  audiences: Map<string, AccessGroup[]>;
  moduleEnabled: boolean;
  moduleKey: string;
}): T[] {
  return input.items.filter((item) => {
    const result = canAccessContent({
      user: input.user,
      targetGroups: input.audiences.get(item.id) ?? [],
      moduleEnabled: input.moduleEnabled,
      status: item.status,
      view: "reader",
      moduleKey: input.moduleKey,
    });
    return result === "ALLOW";
  });
}

export function canReadPublishedContent(input: {
  user: AccessUser;
  targetGroups: AccessGroup[];
  moduleEnabled: boolean;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  moduleKey: string;
}): boolean {
  return (
    canAccessContent({
      ...input,
      view: "reader",
    }) === "ALLOW"
  );
}

export function canPreviewContent(input: {
  user: AccessUser;
  targetGroups: AccessGroup[];
  moduleEnabled: boolean;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  moduleKey: string;
}): boolean {
  return isAllowed(
    canAccessContent({
      ...input,
      view: "adminPreview",
    }),
  );
}

export function readerSeesC4(user: AccessUser, moduleEnabled = true): boolean {
  return canReadPublishedContent({
    user,
    targetGroups: [
      { category: "division", code: "DID" },
      { category: "location", code: "ZLIN_ZA_DVOREM" },
    ],
    moduleEnabled,
    status: "PUBLISHED",
    moduleKey: "news",
  });
}
