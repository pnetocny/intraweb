import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { loadAudienceMap } from "@/lib/audience";
import { isModuleEnabled, isPagesModuleEnabled } from "@/lib/modules";
import { filterRagChunks, type AccessGroup, type AccessUser } from "@/lib/permissions";
import { getGeminiAdapter, getGeminiMode, formatVectorLiteral } from "@/lib/adapters/gemini";
import { getMaxContextChunks, getRagMinSimilarity } from "@/lib/rag/limits";
import { parseTagSlugs } from "@/lib/tag-query";

export type RagSearchHit = {
  chunkId: string;
  content: string;
  chunkIndex: number;
  articleId: string | null;
  documentId: string | null;
  pageId: string | null;
  title: string;
  href: string;
  sourceLabel: "Aktualita" | "Dokument" | "Stránka";
  moduleKey: "news" | "documents" | "pages";
  status: "PUBLISHED";
  targetGroups: AccessGroup[];
  similarity: number;
};

type RawChunkRow = {
  id: string;
  content: string;
  chunkIndex: number;
  articleId: string | null;
  documentId: string | null;
  pageId: string | null;
  articleTitle: string | null;
  articleSlug: string | null;
  documentTitle: string | null;
  pageTitle: string | null;
  pageSlug: string | null;
  similarity: number | null;
  metadata: unknown;
};

function codesFor(user: AccessUser, category: AccessGroup["category"]): string[] {
  return user.groups
    .filter((group) => group.category === category && group.isActive !== false)
    .map((group) => group.code);
}

function audienceSql(
  entityType: "ARTICLE" | "DOCUMENT" | "PAGE",
  entityIdCol: Prisma.Sql,
  codes: string[],
  category: AccessGroup["category"],
): Prisma.Sql {
  const codeCondition =
    codes.length === 0
      ? Prisma.sql`FALSE`
      : Prisma.sql`g.code IN (${Prisma.join(codes)})`;

  return Prisma.sql`(
    NOT EXISTS (
      SELECT 1
      FROM "ContentAudience" ca
      INNER JOIN "GroupDefinition" g ON g.id = ca."groupId"
      WHERE ca."entityType" = ${entityType}::"ContentEntityType"
        AND ca."entityId" = ${entityIdCol}
        AND g.category = ${category}::"GroupCategory"
        AND g."isActive" = true
    )
    OR EXISTS (
      SELECT 1
      FROM "ContentAudience" ca
      INNER JOIN "GroupDefinition" g ON g.id = ca."groupId"
      WHERE ca."entityType" = ${entityType}::"ContentEntityType"
        AND ca."entityId" = ${entityIdCol}
        AND g.category = ${category}::"GroupCategory"
        AND g."isActive" = true
        AND ${codeCondition}
    )
  )`;
}

function sourceAudienceSql(
  user: AccessUser,
  entityType: "ARTICLE" | "DOCUMENT" | "PAGE",
  entityIdCol: Prisma.Sql,
): Prisma.Sql {
  return Prisma.sql`(
    ${audienceSql(entityType, entityIdCol, codesFor(user, "position"), "position")}
    AND ${audienceSql(entityType, entityIdCol, codesFor(user, "division"), "division")}
    AND ${audienceSql(entityType, entityIdCol, codesFor(user, "location"), "location")}
  )`;
}

const QUERY_STOPWORDS = new Set([
  "a",
  "aby",
  "ale",
  "ani",
  "bez",
  "byla",
  "bylo",
  "byly",
  "co",
  "do",
  "ho",
  "i",
  "jak",
  "jaka",
  "jake",
  "jaky",
  "je",
  "jsem",
  "jsou",
  "k",
  "kde",
  "ktera",
  "ktere",
  "ktery",
  "mame",
  "na",
  "nebo",
  "o",
  "od",
  "po",
  "pro",
  "pri",
  "roce",
  "rok",
  "roku",
  "s",
  "se",
  "si",
  "ta",
  "ten",
  "to",
  "u",
  "v",
  "ve",
  "z",
  "za",
  "ze",
]);

function stripDiacritics(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

export function escapeLikePattern(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

function tokenizeQueryNormalized(query: string): string[] {
  const rawTokens = stripDiacritics(query)
    .split(/[^\p{L}\p{N}]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);
  const meaningful = rawTokens.filter((token) => !QUERY_STOPWORDS.has(token));
  const selected = meaningful.length > 0 ? meaningful : rawTokens;
  return [...new Set(selected)].slice(0, 12);
}

function stemForLike(token: string): string {
  if (/^\d+$/.test(token)) {
    return token;
  }
  // Krátký kořen pro české skloňování (např. firemních -> firemni, akcích -> akc)
  if (token.length >= 7) {
    return token.slice(0, token.length - 2);
  }
  if (token.length >= 5) {
    return token.slice(0, token.length - 1);
  }
  return token;
}

function tagFilterSql(tagSlugs: string[]): Prisma.Sql {
  if (tagSlugs.length === 0) {
    return Prisma.sql`TRUE`;
  }
  const required = tagSlugs.length;
  // Statické stránky nemají štítky — při aktivním filtru štítků se tedy nevracejí a filtr neobejdou.
  return Prisma.sql`(
    (
      c."articleId" IS NOT NULL
      AND (
        SELECT COUNT(DISTINCT t.slug)
        FROM "ArticleTag" at
        INNER JOIN "Tag" t ON t.id = at."tagId"
        WHERE at."articleId" = c."articleId"
          AND t.slug IN (${Prisma.join(tagSlugs)})
      ) = ${required}
    )
    OR
    (
      c."documentId" IS NOT NULL
      AND (
        SELECT COUNT(DISTINCT t.slug)
        FROM "DocumentTag" dt
        INNER JOIN "Tag" t ON t.id = dt."tagId"
        WHERE dt."documentId" = c."documentId"
          AND t.slug IN (${Prisma.join(tagSlugs)})
      ) = ${required}
    )
  )`;
}

function normalizedSqlText(columnSql: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`translate(lower(${columnSql}), 'áčďéěíňóřšťúůýž', 'acdeeinorstuuyz')`;
}

function mockLikeFilterSql(tokens: string[], rawQuery: string): Prisma.Sql {
  if (tokens.length === 0) {
    const pattern = `%${escapeLikePattern(stripDiacritics(rawQuery.slice(0, 80)))}%`;
    return Prisma.sql`${normalizedSqlText(Prisma.sql`c.content`)} LIKE ${pattern} ESCAPE '\\'`;
  }

  const clauses = tokens.map((token) => {
    const stem = stemForLike(token);
    const pattern = `%${escapeLikePattern(stem)}%`;
    return Prisma.sql`(
      ${normalizedSqlText(Prisma.sql`c.content`)} LIKE ${pattern} ESCAPE '\\'
      OR ${normalizedSqlText(Prisma.sql`COALESCE(c.metadata->>'categoryName', '')`)} LIKE ${pattern} ESCAPE '\\'
      OR ${normalizedSqlText(Prisma.sql`COALESCE(c.metadata->>'categorySlug', '')`)} LIKE ${pattern} ESCAPE '\\'
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(COALESCE(c.metadata->'tagSlugs', '[]'::jsonb)) AS tag_slug(val)
        WHERE ${normalizedSqlText(Prisma.sql`tag_slug.val`)} LIKE ${pattern} ESCAPE '\\'
      )
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(COALESCE(c.metadata->'tagNames', '[]'::jsonb)) AS tag_name(val)
        WHERE ${normalizedSqlText(Prisma.sql`tag_name.val`)} LIKE ${pattern} ESCAPE '\\'
      )
    )`;
  });

  return Prisma.sql`(${Prisma.join(clauses, " OR ")})`;
}

function extractMetadataText(metadata: unknown): string {
  if (!metadata || typeof metadata !== "object") {
    return "";
  }
  const obj = metadata as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof obj.categoryName === "string") {
    parts.push(obj.categoryName);
  }
  if (typeof obj.categorySlug === "string") {
    parts.push(obj.categorySlug);
  }
  if (Array.isArray(obj.tagNames)) {
    for (const item of obj.tagNames) {
      if (typeof item === "string") {
        parts.push(item);
      }
    }
  }
  if (Array.isArray(obj.tagSlugs)) {
    for (const item of obj.tagSlugs) {
      if (typeof item === "string") {
        parts.push(item);
      }
    }
  }
  return parts.join(" ");
}

function matchesToken(normalizedText: string, token: string): boolean {
  if (normalizedText.includes(token)) {
    return true;
  }
  if (/^\d+$/.test(token)) {
    return false;
  }
  const stem = stemForLike(token);
  return stem.length >= 3 && normalizedText.includes(stem);
}

/**
 * Spočítá normalizované skóre relevance [0..1] v mock režimu na základě shody tokenů dotazu
 * (s důrazem na čísla/roky a shodu v názvu zdroje).
 */
export function computeMockLexicalSimilarity(input: {
  query: string;
  title: string;
  content: string;
  metadata?: unknown;
}): number {
  const tokens = tokenizeQueryNormalized(input.query);
  if (tokens.length === 0) {
    return 0;
  }

  const normalizedTitle = stripDiacritics(input.title);
  const normalizedBody = stripDiacritics(`${input.title} ${input.content} ${extractMetadataText(input.metadata)}`);

  let totalWeight = 0;
  let matchedWeight = 0;
  let titleHits = 0;

  for (const token of tokens) {
    const isNumeric = /^\d{2,}$/.test(token);
    const weight = isNumeric ? 2.0 : 1.0;
    totalWeight += weight;
    if (matchesToken(normalizedBody, token)) {
      matchedWeight += weight;
      if (matchesToken(normalizedTitle, token)) {
        titleHits += 1;
      }
    }
  }

  if (matchedWeight === 0 || totalWeight === 0) {
    return 0;
  }

  const baseScore = matchedWeight / totalWeight;
  const titleBoost = Math.min(0.15, (titleHits / tokens.length) * 0.15);
  return Math.min(1, Number((baseScore + titleBoost).toFixed(4)));
}

function postAnnLexicalBoost(title: string, content: string, tokens: string[]): number {
  if (tokens.length === 0) {
    return 0;
  }
  const haystack = stripDiacritics(`${title} ${content}`);
  let boost = 0;
  for (const token of tokens) {
    if (/^\d{4}$/.test(token) && haystack.includes(token)) {
      boost += 0.12;
    } else if (/^\d{2,}$/.test(token) && haystack.includes(token)) {
      boost += 0.06;
    }
  }
  return Math.min(0.2, boost);
}

function hasTaxonomyTokenBoost(metadata: unknown, tokens: string[]): boolean {
  if (tokens.length === 0) {
    return false;
  }
  const metaText = stripDiacritics(extractMetadataText(metadata));
  if (!metaText) {
    return false;
  }
  return tokens.some((token) => matchesToken(metaText, token));
}

export async function searchRagChunks(input: {
  user: AccessUser;
  query: string;
  tagSlugs?: string[];
}): Promise<RagSearchHit[]> {
  const chatbotEnabled = await isModuleEnabled("chatbot");
  if (!chatbotEnabled) {
    return [];
  }

  const [newsEnabled, documentsEnabled, pagesEnabled] = await Promise.all([
    isModuleEnabled("news"),
    isModuleEnabled("documents"),
    isPagesModuleEnabled(),
  ]);
  if (!newsEnabled && !documentsEnabled && !pagesEnabled) {
    return [];
  }

  const limit = getMaxContextChunks();
  const mode = getGeminiMode();
  const minSimilarity = getRagMinSimilarity(mode);
  const liveEmbeddingModel = (process.env.GEMINI_EMBEDDING_MODEL ?? "").trim();
  const tokens = tokenizeQueryNormalized(input.query);
  const tagSlugs = parseTagSlugs(input.tagSlugs ?? []);

  const articleAudience = sourceAudienceSql(input.user, "ARTICLE", Prisma.sql`c."articleId"`);
  const documentAudience = sourceAudienceSql(input.user, "DOCUMENT", Prisma.sql`c."documentId"`);
  const pageAudience = sourceAudienceSql(input.user, "PAGE", Prisma.sql`c."pageId"`);

  const sourceFilter = Prisma.sql`
    (
      (
        ${newsEnabled}
        AND c."articleId" IS NOT NULL
        AND a.status = 'PUBLISHED'
        AND a."deletedAt" IS NULL
        AND ${articleAudience}
      )
      OR
      (
        ${documentsEnabled}
        AND c."documentId" IS NOT NULL
        AND d.status = 'PUBLISHED'
        AND d."deletedAt" IS NULL
        AND ${documentAudience}
      )
      OR
      (
        ${pagesEnabled}
        AND c."pageId" IS NOT NULL
        AND p.status = 'PUBLISHED'
        AND p."deletedAt" IS NULL
        AND ${pageAudience}
      )
    )
    AND ${tagFilterSql(tagSlugs)}
  `;

  const candidateLimit = Math.min(Math.max(limit * 4, 24), 64);
  let rows: RawChunkRow[] = [];

  if (mode === "live") {
    const [queryVector] = await getGeminiAdapter().embed([input.query], "query");
    if (!queryVector) {
      return [];
    }
    const vectorLiteral = formatVectorLiteral(queryVector);
    // Čisté ORDER BY c.embedding <=> ... bez CASE WHEN, aby PostgreSQL mohl využít HNSW ANN index (#10).
    rows = await prisma.$queryRaw<RawChunkRow[]>(Prisma.sql`
      SELECT
        c.id,
        c.content,
        c."chunkIndex",
        c."articleId",
        c."documentId",
        c."pageId",
        a.title AS "articleTitle",
        a.slug AS "articleSlug",
        d.title AS "documentTitle",
        p.title AS "pageTitle",
        p.slug AS "pageSlug",
        (1 - (c.embedding <=> ${vectorLiteral}::vector))::double precision AS similarity,
        c.metadata
      FROM "DocumentChunk" c
      LEFT JOIN "Article" a ON a.id = c."articleId"
      LEFT JOIN "Document" d ON d.id = c."documentId"
      LEFT JOIN "Page" p ON p.id = c."pageId"
      WHERE ${sourceFilter}
        AND c.embedding IS NOT NULL
        AND c.metadata->>'embeddingMode' = 'live'
        AND c.metadata->>'embeddingModel' = ${liveEmbeddingModel}
      ORDER BY c.embedding <=> ${vectorLiteral}::vector ASC
      LIMIT ${candidateLimit}
    `);
  } else {
    rows = await prisma.$queryRaw<RawChunkRow[]>(Prisma.sql`
      SELECT
        c.id,
        c.content,
        c."chunkIndex",
        c."articleId",
        c."documentId",
        c."pageId",
        a.title AS "articleTitle",
        a.slug AS "articleSlug",
        d.title AS "documentTitle",
        p.title AS "pageTitle",
        p.slug AS "pageSlug",
        NULL::double precision AS similarity,
        c.metadata
      FROM "DocumentChunk" c
      LEFT JOIN "Article" a ON a.id = c."articleId"
      LEFT JOIN "Document" d ON d.id = c."documentId"
      LEFT JOIN "Page" p ON p.id = c."pageId"
      WHERE ${sourceFilter}
        AND ${mockLikeFilterSql(tokens, input.query)}
      ORDER BY c."chunkIndex" ASC
      LIMIT ${candidateLimit}
    `);
  }

  const scoredRows = rows
    .map((row) => {
      const title =
        row.articleTitle ?? row.documentTitle ?? row.pageTitle ?? "";
      const similarity =
        mode === "live"
          ? typeof row.similarity === "number" && Number.isFinite(row.similarity)
            ? row.similarity
            : 0
          : computeMockLexicalSimilarity({
              query: input.query,
              title,
              content: row.content,
              metadata: row.metadata,
            });
      const taxonomyBoost = hasTaxonomyTokenBoost(row.metadata, tokens) ? 0.03 : 0;
      const numericBoost = mode === "live" ? postAnnLexicalBoost(title, row.content, tokens) : 0;
      return {
        row,
        similarity,
        rankScore: similarity + taxonomyBoost + numericBoost,
      };
    })
    .filter((entry) => entry.similarity >= minSimilarity)
    .sort((left, right) => right.rankScore - left.rankScore || left.row.chunkIndex - right.row.chunkIndex)
    .slice(0, limit);

  if (scoredRows.length === 0) {
    return [];
  }

  const articleIds = scoredRows
    .map((entry) => entry.row.articleId)
    .filter((id): id is string => Boolean(id));
  const documentIds = scoredRows
    .map((entry) => entry.row.documentId)
    .filter((id): id is string => Boolean(id));
  const pageIds = scoredRows
    .map((entry) => entry.row.pageId)
    .filter((id): id is string => Boolean(id));

  const [articleAudienceMap, documentAudienceMap, pageAudienceMap] = await Promise.all([
    loadAudienceMap("ARTICLE", articleIds),
    loadAudienceMap("DOCUMENT", documentIds),
    loadAudienceMap("PAGE", pageIds),
  ]);

  const candidates = scoredRows.map(({ row, similarity }) => {
    const moduleKey = row.articleId
      ? ("news" as const)
      : row.documentId
        ? ("documents" as const)
        : ("pages" as const);
    const targetGroups = row.articleId
      ? (articleAudienceMap.get(row.articleId) ?? [])
      : row.documentId
        ? (documentAudienceMap.get(row.documentId) ?? [])
        : (pageAudienceMap.get(row.pageId ?? "") ?? []);
    const moduleEnabled =
      moduleKey === "news" ? newsEnabled : moduleKey === "documents" ? documentsEnabled : pagesEnabled;
    return {
      chunkId: row.id,
      moduleKey,
      moduleEnabled,
      status: "PUBLISHED" as const,
      targetGroups,
      row,
      similarity,
    };
  });

  const allowedIds = new Set(filterRagChunks(input.user, candidates).map((item) => item.chunkId));
  return candidates
    .filter((item) => allowedIds.has(item.chunkId))
    .map((item) => {
      const row = item.row;
      if (row.articleId && row.articleSlug) {
        return {
          chunkId: row.id,
          content: row.content,
          chunkIndex: row.chunkIndex,
          articleId: row.articleId,
          documentId: null,
          pageId: null,
          title: row.articleTitle ?? "Aktualita",
          href: `/aktuality/${row.articleSlug}`,
          sourceLabel: "Aktualita" as const,
          moduleKey: "news" as const,
          status: "PUBLISHED" as const,
          targetGroups: item.targetGroups,
          similarity: item.similarity,
        };
      }
      if (row.pageId && row.pageSlug) {
        return {
          chunkId: row.id,
          content: row.content,
          chunkIndex: row.chunkIndex,
          articleId: null,
          documentId: null,
          pageId: row.pageId,
          title: row.pageTitle ?? "Stránka",
          href: `/stranky/${row.pageSlug}`,
          sourceLabel: "Stránka" as const,
          moduleKey: "pages" as const,
          status: "PUBLISHED" as const,
          targetGroups: item.targetGroups,
          similarity: item.similarity,
        };
      }
      return {
        chunkId: row.id,
        content: row.content,
        chunkIndex: row.chunkIndex,
        articleId: null,
        documentId: row.documentId,
        pageId: null,
        title: row.documentTitle ?? "Dokument",
        href: `/api/v1/documents/${row.documentId}/download`,
        sourceLabel: "Dokument" as const,
        moduleKey: "documents" as const,
        status: "PUBLISHED" as const,
        targetGroups: item.targetGroups,
        similarity: item.similarity,
      };
    });
}
