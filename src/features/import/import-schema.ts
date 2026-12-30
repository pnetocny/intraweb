import { z } from "zod";
import { MAX_TAGS_PER_ITEM } from "@/lib/tags";

export const IMPORT_SPLIT_STRATEGIES = [
  "AUTO",
  "SINGLE_PAGE",
  "SUBPAGES_UNDER_PARENT",
  "NEW_HUB_WITH_SUBPAGES",
  "SINGLE_ARTICLE",
  "SPLIT_INTO_EXISTING_PAGES",
] as const;

export type ImportSplitStrategy = (typeof IMPORT_SPLIT_STRATEGIES)[number];

export const IMPORT_TARGET_TYPES = [
  "NEW_PAGE",
  "NEW_SUBPAGE_OF_EXISTING",
  "NEW_HUB",
  "NEW_ARTICLE",
  "EXISTING_PAGE",
] as const;

export type ImportTargetType = (typeof IMPORT_TARGET_TYPES)[number];

export const IMPORT_EXISTING_PAGE_ACTIONS = [
  "COPY_ONLY",
  "APPEND_TO_EXISTING",
] as const;

export type ImportExistingPageAction = (typeof IMPORT_EXISTING_PAGE_ACTIONS)[number];

export const IMPORT_PAGE_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;

export type ImportPageStatus = (typeof IMPORT_PAGE_STATUSES)[number];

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
  targetPageId: z.string().uuid().optional(),
  targetPageTitle: z.string().max(200).optional(),
  targetPageSlug: z.string().max(200).optional(),
  targetPageStatus: z.enum(IMPORT_PAGE_STATUSES).optional(),
  unmatchedWarning: z.boolean().optional(),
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

export const AnalyzeImportRequestSchema = z
  .object({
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
    splitStrategy: z.enum(IMPORT_SPLIT_STRATEGIES).optional().default("AUTO"),
    targetExistingPageIds: z
      .array(z.string().uuid("Neplatné UUID cílové stránky."))
      .max(10, "Najednou lze vybrat nejvýše 10 cílových stránek.")
      .optional()
      .default([]),
    userInstructions: z
      .string()
      .trim()
      .max(1500, "Vlastní pokyn pro AI může mít nejvýše 1500 znaků.")
      .optional()
      .default(""),
    preserveSourceText: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    const uniqueIds = new Set(data.targetExistingPageIds);
    if (uniqueIds.size !== data.targetExistingPageIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetExistingPageIds"],
        message: "Seznam cílových stránek obsahuje duplicitní ID.",
      });
    }
    if (
      data.splitStrategy === "SPLIT_INTO_EXISTING_PAGES" &&
      data.targetExistingPageIds.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetExistingPageIds"],
        message: "Vyberte alespoň 1 existující cílovou stránku (maximum je 10).",
      });
    }
  });

export type AnalyzeImportRequest = z.infer<typeof AnalyzeImportRequestSchema>;

export const GeminiRawItemSchema = z.object({
  clientId: z.string().min(1).max(64).optional(),
  targetType: z.enum(IMPORT_TARGET_TYPES),
  targetPageId: z.string().nullable().optional(),
  suggestedParentId: z.string().nullable().optional(),
  suggestedParentTempId: z.string().nullable().optional(),
  suggestedParentTitle: z.string().nullable().optional(),
  title: z.string().min(1).max(200),
  slug: z.string().max(200).optional(),
  summary: z.string().max(500).optional().default(""),
  contentMarkdown: z.string().max(100_000).default(""),
  categoryId: z.string().nullable().optional(),
  categoryName: z.string().nullable().optional(),
  tags: z.array(z.string().max(80)).max(10).optional().default([]),
  confidence: z.enum(IMPORT_CONFIDENCE_LEVELS).optional().default("medium"),
  reason: z.string().max(400).optional(),
  rationale: z.string().max(400).optional(),
});

export const GeminiRawResponseSchema = z.object({
  items: z.array(GeminiRawItemSchema).min(1).max(30),
});

export type GeminiRawResponse = z.infer<typeof GeminiRawResponseSchema>;

export const CommitImportItemSchema = z
  .object({
    clientId: z.string().min(1).max(64),
    targetType: z.enum(IMPORT_TARGET_TYPES),
    parentId: z.string().uuid().nullable().optional().default(null),
    parentTempId: z.string().min(1).max(64).nullable().optional().default(null),
    targetPageId: z.string().uuid().nullable().optional().default(null),
    existingPageAction: z
      .enum(IMPORT_EXISTING_PAGE_ACTIONS)
      .optional()
      .default("COPY_ONLY"),
    confirmAppendToPublished: z.boolean().optional().default(false),
    appendWithDivider: z.boolean().optional().default(true),
    title: z.string().trim().min(1, "Název položky je povinný.").max(200),
    slug: z.string().trim().max(200).optional().default(""),
    summary: z.string().trim().max(500).optional().default(""),
    contentMarkdown: z.string().max(100_000),
    categoryId: z.string().uuid().nullable().optional().default(null),
    tags: z.array(z.string().trim().min(1).max(80)).max(MAX_TAGS_PER_ITEM).optional().default([]),
    groupIds: z.array(z.string().uuid()).optional().default([]),
    linkDecisions: z.array(LinkDecisionSchema).optional().default([]),
  })
  .superRefine((item, ctx) => {
    if (item.targetType === "EXISTING_PAGE" && !item.targetPageId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetPageId"],
        message: "U cíle existující stránky je povinné zadat targetPageId.",
      });
    }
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
  status: ImportPageStatus;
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
  canEditPages: boolean;
  canPublishPages: boolean;
  canCreateNews: boolean;
  canCreateDocuments: boolean;
  newsModuleEnabled: boolean;
  documentsModuleEnabled: boolean;
};

export type AnalyzeImportResponse = {
  mode: "mock" | "live";
  splitStrategy: ImportSplitStrategy;
  strategyAppliedNote?: string;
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
  appendedPages: Array<{
    id: string;
    clientId: string;
    title: string;
    slug: string;
    status: ImportPageStatus;
    existingBlockCount: number;
    addedBlockCount: number;
    editHref: string;
  }>;
  copyOnlyPages: Array<{
    id: string;
    clientId: string;
    title: string;
    slug: string;
    status: ImportPageStatus;
    contentMarkdown: string;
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

export const SPLIT_STRATEGY_LABELS: Record<ImportSplitStrategy, string> = {
  AUTO: "Automaticky (AI navrhne strukturu)",
  SINGLE_PAGE: "Jedna nová stránka (sekce jako nadpisy)",
  SUBPAGES_UNDER_PARENT: "Podstránky pod vybraným rozcestníkem",
  NEW_HUB_WITH_SUBPAGES: "Nový rozcestník a podstránky",
  SINGLE_ARTICLE: "Jedna aktualita",
  SPLIT_INTO_EXISTING_PAGES: "Rozdělit do vybraných existujících stránek",
};

export const SPLIT_STRATEGY_DESCRIPTIONS: Record<ImportSplitStrategy, string> = {
  AUTO: "AI sama rozhodne, jak text rozdělit na rozcestník, podstránky nebo časovou aktualitu.",
  SINGLE_PAGE: "Vytvoří přesně 1 koncept stránky a všechny sekce zachová uvnitř jako nadpisy H2/H3.",
  SUBPAGES_UNDER_PARENT: "Nezakládá nový rozcestník — rozdělí text na podstránky pod vybranou nadřazenou stránku.",
  NEW_HUB_WITH_SUBPAGES: "Založí 1 nový rozcestník a pod něj navázané podstránky v rámci jedné dávky.",
  SINGLE_ARTICLE: "Vytvoří přesně 1 koncept aktuality včetně kategorie a štítků.",
  SPLIT_INTO_EXISTING_PAGES: "Nezakládá nové stránky — rozdělí text přesně mezi zvolené stránky.",
};

export const TARGET_TYPE_LABELS: Record<ImportTargetType, string> = {
  NEW_HUB: "Nový rozcestník (stránka)",
  NEW_SUBPAGE_OF_EXISTING: "Podstránka pod existující stránkou",
  NEW_PAGE: "Nová samostatná stránka",
  NEW_ARTICLE: "Nová aktualita",
  EXISTING_PAGE: "Existující stránka",
};

export const PAGE_STATUS_LABELS: Record<ImportPageStatus, string> = {
  DRAFT: "Koncept",
  PUBLISHED: "Publikováno",
  ARCHIVED: "Archivováno",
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
