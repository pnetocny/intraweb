import { z } from "zod";
import { isUuid } from "@/lib/uuid";
import { UNCATEGORIZED_CATEGORY_VALUE } from "@/lib/content-query";

export const DOCUMENT_LIST_SORT_VALUES = [
  "title_asc",
  "title_desc",
  "published_desc",
  "updated_desc",
] as const;

export type DocumentListSortBy = (typeof DOCUMENT_LIST_SORT_VALUES)[number];

export const DOCUMENT_LIST_SORT_OPTIONS: ReadonlyArray<{
  value: DocumentListSortBy;
  label: string;
}> = [
  { value: "title_asc", label: "Podle názvu A–Z" },
  { value: "title_desc", label: "Podle názvu Z–A" },
  { value: "published_desc", label: "Nejnovější publikované" },
  { value: "updated_desc", label: "Naposledy aktualizované" },
];

export const DOCUMENT_LIST_MIN_LIMIT = 1;
export const DOCUMENT_LIST_MAX_LIMIT = 100;
export const DOCUMENT_LIST_DEFAULT_LIMIT = 50;
export const DOCUMENT_LIST_MAX_TITLE_LENGTH = 200;
export const DOCUMENT_LIST_MAX_TAGS = 10;
export const DOCUMENT_LIST_MAX_GROUPS = 5;

/**
 * Jedna skupina štítků v CNF normální formě:
 * - uvnitř skupiny platí `nebo` (OR — stačí alespoň jeden štítek ze skupiny),
 * - mezi skupinami platí `a současně` (AND — dokument musí splnit všechny skupiny).
 */
export type DocumentListTagGroup = {
  tagSlugs: string[];
};

const TAG_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidSingleTagSlug(value: string): boolean {
  return value.length > 0 && value.length <= 100 && TAG_SLUG_REGEX.test(value);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Rozparsuje uložený řetězec `tagSlug` (jeden štítek nebo čárkou oddělené štítky)
 * na pole unikátních platných slugů (max. 10).
 */
export function parseDocumentListTagSlugs(value: unknown): string[] {
  const rawParts: string[] = [];
  if (typeof value === "string") {
    if (value.trim()) {
      rawParts.push(...value.split(","));
    }
  } else if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === "string" && item.trim()) {
        rawParts.push(...item.split(","));
      }
    }
  }

  const slugs: string[] = [];
  const seen = new Set<string>();
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!isValidSingleTagSlug(trimmed) || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    slugs.push(trimmed);
    if (slugs.length >= DOCUMENT_LIST_MAX_TAGS) {
      break;
    }
  }
  return slugs;
}

export function serializeDocumentListTagSlugs(slugs: ReadonlyArray<string>): string {
  return parseDocumentListTagSlugs(slugs).join(",");
}

export function isValidSerializedTagSlugs(value: string): boolean {
  if (value === "") {
    return true;
  }
  const parts = value.split(",");
  if (parts.length > DOCUMENT_LIST_MAX_TAGS) {
    return false;
  }
  const seen = new Set<string>();
  for (const part of parts) {
    if (!isValidSingleTagSlug(part) || seen.has(part)) {
      return false;
    }
    seen.add(part);
  }
  return true;
}

const strictTagSlugItemSchema = z
  .string()
  .min(1)
  .max(100)
  .refine((value) => isValidSingleTagSlug(value), { message: "invalid_tag_slug" });

export const documentListTagGroupSchema = z
  .object({
    tagSlugs: z
      .array(strictTagSlugItemSchema)
      .min(1, "empty_tag_group")
      .max(DOCUMENT_LIST_MAX_TAGS, "too_many_tags")
      .refine((slugs) => new Set(slugs).size === slugs.length, {
        message: "duplicate_tag_in_group",
      }),
  })
  .strict();

export const documentListTagGroupsArraySchema = z
  .array(documentListTagGroupSchema)
  .max(DOCUMENT_LIST_MAX_GROUPS, "too_many_groups")
  .refine(
    (groups) =>
      groups.reduce((sum, group) => sum + group.tagSlugs.length, 0) <= DOCUMENT_LIST_MAX_TAGS,
    { message: "too_many_total_tags" },
  );

/**
 * Přísná Zod validace `tagGroupsJson` (prázdný řetězec, serializovaný JSON řetězec nebo pole skupin).
 */
export function validateDocumentListTagGroups(
  raw: unknown,
): { ok: true; groups: DocumentListTagGroup[]; serialized: string } | { ok: false; issues: string[] } {
  if (raw === undefined || raw === null || raw === "") {
    return { ok: true, groups: [], serialized: "" };
  }

  let candidate: unknown = raw;
  if (typeof raw === "string") {
    if (raw.length > 4000) {
      return { ok: false, issues: ["documentList.tagGroupsJson"] };
    }
    try {
      candidate = JSON.parse(raw) as unknown;
    } catch {
      return { ok: false, issues: ["documentList.tagGroupsJson"] };
    }
  }

  const parsed = documentListTagGroupsArraySchema.safeParse(candidate);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? `.${issue.path.join(".")}` : "";
      return `documentList.tagGroupsJson${path}`;
    });
    return { ok: false, issues };
  }

  return {
    ok: true,
    groups: parsed.data,
    serialized: serializeDocumentListTagGroups(parsed.data),
  };
}

/**
 * Bezpečně očistí a normalizuje `tagGroupsJson`:
 * - odstraní neplatné slugy a duplicity uvnitř skupiny,
 * - odstraní prázdné skupiny,
 * - ořízne na max. 5 skupin a max. 10 štítků celkem.
 */
export function sanitizeDocumentListTagGroups(raw: unknown): DocumentListTagGroup[] {
  if (raw === undefined || raw === null || raw === "") {
    return [];
  }

  let candidate: unknown = raw;
  if (typeof raw === "string") {
    try {
      candidate = JSON.parse(raw) as unknown;
    } catch {
      return [];
    }
  }

  if (!Array.isArray(candidate)) {
    return [];
  }

  const groups: DocumentListTagGroup[] = [];
  let totalTags = 0;

  for (const rawGroup of candidate) {
    if (groups.length >= DOCUMENT_LIST_MAX_GROUPS || totalTags >= DOCUMENT_LIST_MAX_TAGS) {
      break;
    }
    if (!isPlainRecord(rawGroup) || !Array.isArray(rawGroup.tagSlugs)) {
      continue;
    }
    const seen = new Set<string>();
    const tagSlugs: string[] = [];

    for (const item of rawGroup.tagSlugs) {
      if (totalTags >= DOCUMENT_LIST_MAX_TAGS) {
        break;
      }
      if (typeof item !== "string") {
        continue;
      }
      const trimmed = item.trim();
      if (!isValidSingleTagSlug(trimmed) || seen.has(trimmed)) {
        continue;
      }
      seen.add(trimmed);
      tagSlugs.push(trimmed);
      totalTags += 1;
    }

    if (tagSlugs.length > 0) {
      groups.push({ tagSlugs });
    }
  }

  return groups;
}

export function serializeDocumentListTagGroups(groups: ReadonlyArray<DocumentListTagGroup>): string {
  const clean = sanitizeDocumentListTagGroups(groups);
  if (clean.length === 0) {
    return "";
  }
  return JSON.stringify(clean);
}

export function countTagGroupsTotalTags(groups: ReadonlyArray<DocumentListTagGroup>): number {
  return groups.reduce((sum, group) => sum + group.tagSlugs.length, 0);
}

/**
 * Vrátí efektivní CNF skupiny z props bloku se zpětnou kompatibilitou pro starší `tagSlug`
 * (jeden štítek -> `[{ tagSlugs: [slug] }]`, více čárkou oddělených -> AND skupin `[{ tagSlugs: [s1] }, { tagSlugs: [s2] }]`).
 */
export function resolveEffectiveTagGroups(props: {
  tagGroupsJson?: unknown;
  tagSlug?: unknown;
}): DocumentListTagGroup[] {
  const fromGroups = sanitizeDocumentListTagGroups(props.tagGroupsJson);
  if (fromGroups.length > 0) {
    return fromGroups;
  }
  const legacySlugs = parseDocumentListTagSlugs(props.tagSlug);
  if (legacySlugs.length > 0) {
    return legacySlugs
      .slice(0, DOCUMENT_LIST_MAX_GROUPS)
      .map((slug) => ({ tagSlugs: [slug] }));
  }
  return [];
}

/**
 * Vyhodnotí CNF skupiny nad množinou slugů jednoho dokumentu (1:1 s Prisma where).
 */
export function matchesDocumentTagGroups(
  documentTagSlugs: ReadonlySet<string>,
  rawGroups: ReadonlyArray<DocumentListTagGroup>,
): boolean {
  const groups = sanitizeDocumentListTagGroups(rawGroups);
  if (groups.length === 0) {
    return true;
  }
  return groups.every((group) => group.tagSlugs.some((slug) => documentTagSlugs.has(slug)));
}

/**
 * Vrátí jednoduchý query štítek pro `/dokumenty?tag=...`, pokud jde o čistou 1-skupinu s 1 štítkem
 * nebo více 1-štítkových skupin (AND). Při použití OR (skupina s 2+ štítky) vrátí prázdné pole.
 */
export function extractSimpleAndTagSlugs(groups: ReadonlyArray<DocumentListTagGroup>): string[] {
  const clean = sanitizeDocumentListTagGroups(groups);
  if (clean.length === 0) {
    return [];
  }
  if (clean.some((group) => group.tagSlugs.length > 1)) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const group of clean) {
    const slug = group.tagSlugs[0];
    if (slug && !seen.has(slug)) {
      seen.add(slug);
      result.push(slug);
    }
  }
  return result;
}

export type TagRuleSummarySegment =
  | { kind: "text"; value: string }
  | { kind: "tag"; value: string };

/**
 * Vytvoří lidsky čitelný český popis CNF pravidla se závorkami bez technického AND/OR:
 * např. „Zobrazí dokumenty se štítky (A nebo B) a současně (C).“
 */
export function buildTagGroupsSummarySegments(
  rawGroups: ReadonlyArray<DocumentListTagGroup>,
  tagNameMap?: ReadonlyMap<string, string>,
): TagRuleSummarySegment[] {
  const groups = sanitizeDocumentListTagGroups(rawGroups);
  if (groups.length === 0) {
    return [];
  }

  const totalTags = countTagGroupsTotalTags(groups);
  const segments: TagRuleSummarySegment[] = [
    {
      kind: "text",
      value:
        totalTags === 1
          ? "Zobrazí dokumenty se štítkem "
          : "Zobrazí dokumenty se štítky ",
    },
  ];

  groups.forEach((group, groupIndex) => {
    if (groupIndex > 0) {
      segments.push({ kind: "text", value: " a současně " });
    }
    segments.push({ kind: "text", value: "(" });
    group.tagSlugs.forEach((slug, tagIndex) => {
      if (tagIndex > 0) {
        segments.push({ kind: "text", value: " nebo " });
      }
      segments.push({ kind: "tag", value: tagNameMap?.get(slug) ?? slug });
    });
    segments.push({ kind: "text", value: ")" });
  });

  segments.push({ kind: "text", value: "." });
  return segments;
}

export function formatTagGroupsSummary(
  groups: ReadonlyArray<DocumentListTagGroup>,
  tagNameMap?: ReadonlyMap<string, string>,
): string {
  return buildTagGroupsSummarySegments(groups, tagNameMap)
    .map((segment) => segment.value)
    .join("");
}

export const documentListTitleSchema = z
  .string()
  .max(DOCUMENT_LIST_MAX_TITLE_LENGTH);

export const documentListCategoryIdSchema = z
  .string()
  .refine((value) => value === "" || value === UNCATEGORIZED_CATEGORY_VALUE || isUuid(value), {
    message: "invalid_category_id",
  });

export const documentListTagSlugSchema = z
  .string()
  .max(DOCUMENT_LIST_MAX_TAGS * 101)
  .refine((value) => isValidSerializedTagSlugs(value), {
    message: "invalid_tag_slug",
  });

export const documentListSortBySchema = z.enum(DOCUMENT_LIST_SORT_VALUES);

export const documentListLimitSchema = z
  .number()
  .int()
  .min(DOCUMENT_LIST_MIN_LIMIT)
  .max(DOCUMENT_LIST_MAX_LIMIT);

export const documentListShowArchivedSchema = z.boolean();

export const documentListPropsSchema = z.object({
  title: documentListTitleSchema.default(""),
  categoryId: documentListCategoryIdSchema.default(""),
  tagSlug: documentListTagSlugSchema.default(""),
  tagGroupsJson: z
    .string()
    .default("")
    .refine((value) => validateDocumentListTagGroups(value).ok, {
      message: "invalid_tag_groups_json",
    }),
  sortBy: documentListSortBySchema.default("title_asc"),
  limit: documentListLimitSchema.default(DOCUMENT_LIST_DEFAULT_LIMIT),
  showArchived: documentListShowArchivedSchema.default(false),
});

export type DocumentListBlockProps = z.infer<typeof documentListPropsSchema>;

export const DEFAULT_DOCUMENT_LIST_PROPS: DocumentListBlockProps = {
  title: "",
  categoryId: "",
  tagSlug: "",
  tagGroupsJson: "",
  sortBy: "title_asc",
  limit: DOCUMENT_LIST_DEFAULT_LIMIT,
  showArchived: false,
};

const ALLOWED_PROP_KEYS = new Set<string>([
  "title",
  "categoryId",
  "tagSlug",
  "tagGroupsJson",
  "sortBy",
  "limit",
  "showArchived",
]);

export function validateDocumentListProps(
  raw: unknown,
): { ok: true; data: DocumentListBlockProps } | { ok: false; issues: string[] } {
  const input = isPlainRecord(raw) ? raw : {};

  if (input.tagGroupsJson !== undefined && typeof input.tagGroupsJson !== "string") {
    const groupsCheck = validateDocumentListTagGroups(input.tagGroupsJson);
    if (!groupsCheck.ok) {
      return { ok: false, issues: groupsCheck.issues };
    }
    return validateDocumentListProps({ ...input, tagGroupsJson: groupsCheck.serialized });
  }

  const parsed = documentListPropsSchema.safeParse(input);
  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }
  const issues = parsed.error.issues.map((issue) => {
    const field = issue.path.join(".") || "props";
    return `documentList.${field}`;
  });
  return { ok: false, issues };
}

export function parseDocumentListProps(raw: unknown): DocumentListBlockProps {
  const input = isPlainRecord(raw) ? raw : {};
  const normalizedInput =
    input.tagGroupsJson !== undefined && typeof input.tagGroupsJson !== "string"
      ? {
          ...input,
          tagGroupsJson: serializeDocumentListTagGroups(
            sanitizeDocumentListTagGroups(input.tagGroupsJson),
          ),
        }
      : input;

  const parsed = documentListPropsSchema.safeParse(normalizedInput);
  if (parsed.success) {
    const cleanGroups = sanitizeDocumentListTagGroups(parsed.data.tagGroupsJson);
    return {
      ...parsed.data,
      tagGroupsJson: serializeDocumentListTagGroups(cleanGroups),
    };
  }

  const titleRes = documentListTitleSchema.safeParse(normalizedInput.title);
  const categoryRes = documentListCategoryIdSchema.safeParse(normalizedInput.categoryId);
  const tagRes = documentListTagSlugSchema.safeParse(normalizedInput.tagSlug);
  const sortRes = documentListSortBySchema.safeParse(normalizedInput.sortBy);
  const limitRes = documentListLimitSchema.safeParse(normalizedInput.limit);
  const archivedRes = documentListShowArchivedSchema.safeParse(normalizedInput.showArchived);

  const sanitizedTagSlug = tagRes.success
    ? tagRes.data
    : serializeDocumentListTagSlugs(parseDocumentListTagSlugs(normalizedInput.tagSlug));
  const sanitizedTagGroupsJson = serializeDocumentListTagGroups(
    sanitizeDocumentListTagGroups(normalizedInput.tagGroupsJson),
  );

  return {
    title: titleRes.success
      ? titleRes.data
      : typeof normalizedInput.title === "string"
        ? normalizedInput.title.slice(0, DOCUMENT_LIST_MAX_TITLE_LENGTH)
        : DEFAULT_DOCUMENT_LIST_PROPS.title,
    categoryId: categoryRes.success ? categoryRes.data : DEFAULT_DOCUMENT_LIST_PROPS.categoryId,
    tagSlug: sanitizedTagSlug,
    tagGroupsJson: sanitizedTagGroupsJson,
    sortBy: sortRes.success ? sortRes.data : DEFAULT_DOCUMENT_LIST_PROPS.sortBy,
    limit: limitRes.success ? limitRes.data : DEFAULT_DOCUMENT_LIST_PROPS.limit,
    showArchived: archivedRes.success
      ? archivedRes.data
      : DEFAULT_DOCUMENT_LIST_PROPS.showArchived,
  };
}

export function sanitizeDocumentListProps(raw: unknown): {
  props: DocumentListBlockProps;
  changed: boolean;
} {
  const input = isPlainRecord(raw) ? raw : {};
  const next = parseDocumentListProps(input);

  const hasUnknownKey = Object.keys(input).some((key) => !ALLOWED_PROP_KEYS.has(key));
  const changed =
    hasUnknownKey ||
    input.title !== next.title ||
    input.categoryId !== next.categoryId ||
    input.tagSlug !== next.tagSlug ||
    (input.tagGroupsJson ?? "") !== next.tagGroupsJson ||
    input.sortBy !== next.sortBy ||
    input.limit !== next.limit ||
    input.showArchived !== next.showArchived;

  return { props: next, changed };
}

export type ResolvedDocumentListItem = {
  id: string;
  title: string;
  description: string | null;
  fileName: string;
  mimeType: string;
  byteSize: number;
  status: "PUBLISHED" | "ARCHIVED";
  updatedAt: string;
  publishedAt: string | null;
  categoryName: string;
  categorySlug: string;
  tags: Array<{ id: string; slug: string; name: string }>;
};

export type ResolvedDocumentList = {
  moduleEnabled: boolean;
  items: ResolvedDocumentListItem[];
  categorySlug: string | null;
  categoryName: string | null;
  tagSlugs: string[];
  hasTagFilter: boolean;
};

export type ResolvedDocumentListsMap = Record<string, ResolvedDocumentList>;

type WalkableBlock = {
  id?: string;
  type: string;
  props?: Record<string, unknown>;
  children?: WalkableBlock[];
};

export function documentListBlockKey(block: { id?: string }, occurrenceIndex: number): string {
  if (typeof block.id === "string" && block.id.trim()) {
    return block.id;
  }
  return `doclist-${occurrenceIndex}`;
}

export function extractDocumentListBlocks(
  body: unknown,
): Array<{ key: string; props: DocumentListBlockProps }> {
  if (!Array.isArray(body)) {
    return [];
  }
  const results: Array<{ key: string; props: DocumentListBlockProps }> = [];
  let occurrence = 0;

  const walk = (nodes: unknown[]) => {
    for (const item of nodes) {
      if (!isPlainRecord(item) || typeof item.type !== "string") {
        continue;
      }
      const block = item as WalkableBlock;
      if (block.type === "documentList") {
        const key = documentListBlockKey(block, occurrence);
        occurrence += 1;
        results.push({
          key,
          props: parseDocumentListProps(block.props),
        });
      }
      if (Array.isArray(block.children) && block.children.length > 0) {
        walk(block.children);
      }
    }
  };

  walk(body);
  return results;
}
