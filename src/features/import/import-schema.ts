import { z } from "zod";
import { MAX_TAGS_PER_ITEM } from "@/lib/tags";

export const IMPORT_TARGET_TYPES = [
  "NEW_PAGE",
  "NEW_SUBPAGE_OF_EXISTING",
  "NEW_HUB",
  "NEW_ARTICLE",
] as const;

export type ImportTargetType = (typeof IMPORT_TARGET_TYPES)[number];

export const IMPORT_LINK_KINDS = [
  "GOOGLE_DRIVE_DOC",
  "GOOGLE_DRIVE_FOLDER",
  "EXTERNAL_HTTPS",
  "OLD_INTERNAL",
  "BLOCKED_UNSAFE",
] as const;

export type ImportLinkKind = (typeof IMPORT_LINK_KINDS)[number];

export const IMPORT_LINK_ACTIONS = [
  "keep",
  "keep_with_reminder",
  "remove",
] as const;

export type ImportLinkAction = (typeof IMPORT_LINK_ACTIONS)[number];

export const IMPORT_CONFIDENCE_LEVELS = ["high", "medium", "low"] as const;

export type ImportConfidence = (typeof IMPORT_CONFIDENCE_LEVELS)[number];

export const DetectedLinkSchema = z.object({
  id: z.string().min(1).max(64),
  url: z.string().min(1).max(2048),
  label: z.string().max(300),
  kind: z.enum(IMPORT_LINK_KINDS),
  safe: z.boolean(),
  defaultAction: z.enum(IMPORT_LINK_ACTIONS),
  note: z.string().max(300),
});

export type DetectedLink = z.infer<typeof DetectedLinkSchema>;

export const LinkDecisionSchema = z.object({
  url: z.string().min(1).max(2048),
  label: z.string().max(300).optional().default(""),
  action: z.enum(IMPORT_LINK_ACTIONS),
});

export type LinkDecision = z.infer<typeof LinkDecisionSchema>;

export const ProposedImportItemSchema = z.object({
  clientId: z.string().min(1).max(64),
  targetType: z.enum(IMPORT_TARGET_TYPES),
  suggestedParentId: z.string().uuid().nullable(),
  suggestedParentTempId: z.string().min(1).max(64).nullable(),
  suggestedParentTitle: z.string().max(200).nullable(),
  possibleDuplicatePageId: z.string().uuid().nullable(),
  possibleDuplicatePageTitle: z.string().max(200).nullable(),
  possibleDuplicatePageSlug: z.string().max(200).nullable(),
  title: z.string().min(1).max(200),
  slug: z.string().min(1).max(200),
  summary: z.string().max(500),
  contentMarkdown: z.string().max(100_000),
  categoryId: z.string().uuid().nullable(),
  categoryName: z.string().max(120).nullable(),
  tags: z.array(z.string().min(1).max(80)).max(MAX_TAGS_PER_ITEM),
  confidence: z.enum(IMPORT_CONFIDENCE_LEVELS),
  reason: z.string().min(1).max(400),
  detectedLinks: z.array(DetectedLinkSchema),
  attachmentHints: z.array(z.string().min(1).max(400)),
});

export type ProposedImportItem = z.infer<typeof ProposedImportItemSchema>;

export const AnalyzeImportRequestSchema = z.object({
  sourceText: z
    .string()
    .trim()
    .min(1, "Vložte text ze starého intranetu.")
    .max(200_000, "Text je příliš dlouhý (maximum je 200 000 znaků)."),
  defaultTopic: z.string().trim().max(200).optional().default(""),
  defaultParentPageId: z
    .string()
    .trim()
    .uuid()
    .nullable()
    .optional()
    .default(null),
});

export type AnalyzeImportRequest = z.infer<typeof AnalyzeImportRequestSchema>;

export const GeminiRawItemSchema = z.object({
  clientId: z.string().min(1).max(64).optional(),
  targetType: z.enum(IMPORT_TARGET_TYPES),
  suggestedParentId: z.string().nullable().optional(),
  suggestedParentTempId: z.string().nullable().optional(),
  suggestedParentTitle: z.string().nullable().optional(),
  title: z.string().min(1).max(200),
  slug: z.string().max(200).optional(),
  summary: z.string().max(500).optional().default(""),
  contentMarkdown: z.string().min(1).max(100_000),
  categoryId: z.string().nullable().optional(),
  categoryName: z.string().nullable().optional(),
  tags: z.array(z.string().max(80)).max(10).optional().default([]),
  confidence: z.enum(IMPORT_CONFIDENCE_LEVELS).optional().default("medium"),
  reason: z.string().min(1).max(400),
});

export const GeminiRawResponseSchema = z.object({
  items: z.array(GeminiRawItemSchema).min(1).max(30),
});

export type GeminiRawResponse = z.infer<typeof GeminiRawResponseSchema>;

export const CommitImportItemSchema = z.object({
  clientId: z.string().min(1).max(64),
  targetType: z.enum(IMPORT_TARGET_TYPES),
  parentId: z.string().uuid().nullable().optional().default(null),
  parentTempId: z.string().min(1).max(64).nullable().optional().default(null),
  title: z.string().trim().min(1, "Název položky je povinný.").max(200),
  slug: z.string().trim().max(200).optional().default(""),
  summary: z.string().trim().max(500).optional().default(""),
  contentMarkdown: z.string().max(100_000),
  categoryId: z.string().uuid().nullable().optional().default(null),
  tags: z.array(z.string().trim().min(1).max(80)).max(MAX_TAGS_PER_ITEM).optional().default([]),
  groupIds: z.array(z.string().uuid()).optional().default([]),
  linkDecisions: z.array(LinkDecisionSchema).optional().default([]),
});

export type CommitImportItem = z.infer<typeof CommitImportItemSchema>;

export const CommitImportRequestSchema = z.object({
  mode: z.enum(["mock", "live"]).optional().default("mock"),
  items: z.array(CommitImportItemSchema).max(30).default([]),
  attachmentCategoryId: z.string().uuid().nullable().optional().default(null),
  attachmentGroupIds: z.array(z.string().uuid()).optional().default([]),
  attachmentTags: z.array(z.string().trim().min(1).max(80)).max(MAX_TAGS_PER_ITEM).optional().default([]),
});

export type CommitImportRequest = z.infer<typeof CommitImportRequestSchema>;

export type ImportContextPage = {
  id: string;
  title: string;
  slug: string;
  parentId: string | null;
  isHub: boolean;
};

export type ImportContextCategory = {
  id: string;
  slug: string;
  name: string;
};

export type ImportContextTag = {
  id: string;
  slug: string;
  name: string;
};

export type ImportCapabilities = {
  canCreatePages: boolean;
  canCreateNews: boolean;
  canCreateDocuments: boolean;
  newsModuleEnabled: boolean;
  documentsModuleEnabled: boolean;
};

export type AnalyzeImportResponse = {
  mode: "mock" | "live";
  items: ProposedImportItem[];
  capabilities: ImportCapabilities;
  context: {
    pages: ImportContextPage[];
    categories: ImportContextCategory[];
    tags: ImportContextTag[];
  };
};

export type CommitImportResponse = {
  pages: Array<{
    id: string;
    clientId: string;
    title: string;
    slug: string;
    status: "DRAFT";
    isHub: boolean;
    parentId: string | null;
    editHref: string;
  }>;
  articles: Array<{
    id: string;
    clientId: string;
    title: string;
    slug: string;
    status: "DRAFT";
    editHref: string;
  }>;
  documents: Array<{
    id: string;
    title: string;
    fileName: string;
    status: "DRAFT";
    manageHref: string;
  }>;
  skippedUnsafeLinks: number;
};

export const TARGET_TYPE_LABELS: Record<ImportTargetType, string> = {
  NEW_HUB: "Nový rozcestník (stránka)",
  NEW_SUBPAGE_OF_EXISTING: "Podstránka pod existující stránkou",
  NEW_PAGE: "Nová samostatná stránka",
  NEW_ARTICLE: "Nová aktualita",
};

export const LINK_KIND_LABELS: Record<ImportLinkKind, string> = {
  GOOGLE_DRIVE_DOC: "Google Dokument / Tabulka",
  GOOGLE_DRIVE_FOLDER: "Google Disk (složka / soubor)",
  EXTERNAL_HTTPS: "Externí odkaz",
  OLD_INTERNAL: "Starý interní odkaz — přemapovat",
  BLOCKED_UNSAFE: "Blokovaný nebezpečný odkaz",
};

export const CONFIDENCE_LABELS: Record<ImportConfidence, string> = {
  high: "Vysoká jistota",
  medium: "Střední jistota",
  low: "Nízká jistota",
};
