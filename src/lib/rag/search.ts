import { prisma } from "@/lib/db";
import { loadAudienceMap } from "@/lib/audience";
import { isModuleEnabled } from "@/lib/modules";
import { filterRagChunks, type AccessGroup, type AccessUser } from "@/lib/permissions";
import { getGeminiAdapter, getGeminiMode, formatVectorLiteral } from "@/lib/adapters/gemini";
import { getMaxContextChunks } from "@/lib/rag/limits";
import { parseTagSlugs } from "@/lib/tag-query";

export type RagSearchHit = {
  chunkId: string;
  content: string;
  chunkIndex: number;
  articleId: string | null;
  documentId: string | null;
  title: string;
  href: string;
  moduleKey: "news" | "documents";
  status: "PUBLISHED";
  targetGroups: AccessGroup[];
};

type RawChunkRow = {
  id: string;
  content: string;
  chunkIndex: number;
  articleId: string | null;
  documentId: string | null;
  articleTitle: string | null;
  articleSlug: string | null;
  documentTitle: string | null;
};

function codesFor(user: AccessUser, category: AccessGroup["category"]): string[] {
  return user.groups
    .filter((group) => group.category === category && group.isActive !== false)
    .map((group) => group.code);
}

function audienceSql(entityType: "ARTICLE" | "DOCUMENT", entityIdSql: string, codes: string[], category: string): string {
  const codeList =
    codes.length === 0
      ? "ARRAY[]::text[]"
      : `ARRAY[${codes.map((code) => `'${code.replace(/'/g, "''")}'`).join(",")}]::text[]`;
  return `(
    NOT EXISTS (
      SELECT 1
      FROM "ContentAudience" ca
      INNER JOIN "GroupDefinition" g ON g.id = ca."groupId"
      WHERE ca."entityType" = '${entityType}'
        AND ca."entityId" = ${entityIdSql}
        AND g.category = '${category}'
        AND g."isActive" = true
    )
    OR EXISTS (
      SELECT 1
      FROM "ContentAudience" ca
      INNER JOIN "GroupDefinition" g ON g.id = ca."groupId"
      WHERE ca."entityType" = '${entityType}'
        AND ca."entityId" = ${entityIdSql}
        AND g.category = '${category}'
        AND g."isActive" = true
        AND g.code = ANY(${codeList})
    )
  )`;
}

function sourceAudienceSql(user: AccessUser, entityType: "ARTICLE" | "DOCUMENT", entityIdSql: string): string {
  return [
    audienceSql(entityType, entityIdSql, codesFor(user, "position"), "position"),
    audienceSql(entityType, entityIdSql, codesFor(user, "division"), "division"),
    audienceSql(entityType, entityIdSql, codesFor(user, "location"), "location"),
  ].join(" AND ");
}

const QUERY_STOPWORDS = new Set([
  "a",
  "aby",
  "ale",
  "ani",
  "bez",
  "co",
  "do",
  "ho",
  "i",
  "jak",
  "jaká",
  "jaké",
  "jaký",
  "je",
  "jsem",
  "jsou",
  "k",
  "kde",
  "která",
  "které",
  "který",
  "máme",
  "na",
  "nebo",
  "o",
  "od",
  "po",
  "pro",
  "při",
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

function tokenizeQuery(query: string): string[] {
  const tokens = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);
  const meaningful = tokens.filter((token) => !QUERY_STOPWORDS.has(token));
  return (meaningful.length > 0 ? meaningful : tokens).slice(0, 12);
}

function sqlStringList(values: string[]): string {
  return values.map((value) => `'${value.replace(/'/g, "''")}'`).join(", ");
}

function tagFilterSql(tagSlugs: string[]): string {
  if (tagSlugs.length === 0) {
    return "TRUE";
  }
  const slugList = sqlStringList(tagSlugs);
  const required = tagSlugs.length;
  return `(
    (
      c."articleId" IS NOT NULL
      AND (
        SELECT COUNT(DISTINCT t.slug)
        FROM "ArticleTag" at
        INNER JOIN "Tag" t ON t.id = at."tagId"
        WHERE at."articleId" = c."articleId"
          AND t.slug IN (${slugList})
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
          AND t.slug IN (${slugList})
      ) = ${required}
    )
  )`;
}

function tagMatchSql(tokens: string[]): string {
  if (tokens.length === 0) {
    return "FALSE";
  }
  const clauses = tokens.map((token) => {
    const safe = token.replace(/'/g, "''");
    return `(
      EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(COALESCE(c.metadata->'tagSlugs', '[]'::jsonb)) slug
        WHERE slug ILIKE '%${safe}%'
      )
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(COALESCE(c.metadata->'tagNames', '[]'::jsonb)) name
        WHERE name ILIKE '%${safe}%'
      )
      OR COALESCE(c.metadata->>'categorySlug', '') ILIKE '%${safe}%'
      OR COALESCE(c.metadata->>'categoryName', '') ILIKE '%${safe}%'
    )`;
  });
  return `(${clauses.join(" OR ")})`;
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

  const newsEnabled = await isModuleEnabled("news");
  const documentsEnabled = await isModuleEnabled("documents");
  if (!newsEnabled && !documentsEnabled) {
    return [];
  }

  const limit = getMaxContextChunks();
  const mode = getGeminiMode();
  const liveEmbeddingModel = (process.env.GEMINI_EMBEDDING_MODEL ?? "").trim().replace(/'/g, "''");
  const tokens = tokenizeQuery(input.query);
  const tagSlugs = parseTagSlugs(input.tagSlugs ?? []);
  const articleAudience = sourceAudienceSql(input.user, "ARTICLE", `c."articleId"`);
  const documentAudience = sourceAudienceSql(input.user, "DOCUMENT", `c."documentId"`);

  const sourceFilter = `
    (
      (
        ${newsEnabled ? "TRUE" : "FALSE"}
        AND c."articleId" IS NOT NULL
        AND a.status = 'PUBLISHED'
        AND a."deletedAt" IS NULL
        AND ${articleAudience}
      )
      OR
      (
        ${documentsEnabled ? "TRUE" : "FALSE"}
        AND c."documentId" IS NOT NULL
        AND d.status = 'PUBLISHED'
        AND d."deletedAt" IS NULL
        AND ${documentAudience}
      )
    )
    AND ${tagFilterSql(tagSlugs)}
  `;

  let rows: RawChunkRow[] = [];
  if (mode === "live") {
    const [queryVector] = await getGeminiAdapter().embed([input.query], "query");
    if (!queryVector) {
      return [];
    }
    const vectorLiteral = formatVectorLiteral(queryVector);
    rows = await prisma.$queryRawUnsafe<RawChunkRow[]>(
      `
      SELECT
        c.id,
        c.content,
        c."chunkIndex",
        c."articleId",
        c."documentId",
        a.title AS "articleTitle",
        a.slug AS "articleSlug",
        d.title AS "documentTitle"
      FROM "DocumentChunk" c
      LEFT JOIN "Article" a ON a.id = c."articleId"
      LEFT JOIN "Document" d ON d.id = c."documentId"
      WHERE ${sourceFilter}
        AND c.embedding IS NOT NULL
        AND c.metadata->>'embeddingMode' = 'live'
        AND c.metadata->>'embeddingModel' = '${liveEmbeddingModel}'
      ORDER BY
        CASE WHEN ${tagMatchSql(tokens)} THEN 0 ELSE 1 END,
        c.embedding <=> '${vectorLiteral}'::vector
      LIMIT ${limit}
      `,
    );
  } else {
    const likeClauses =
      tokens.length === 0
        ? ["c.content ILIKE $1"]
        : tokens.map((_, index) => `c.content ILIKE $${index + 1}`);
    const params = tokens.length === 0 ? [`%${input.query.slice(0, 80)}%`] : tokens.map((token) => `%${token}%`);
    const scoreSql =
      tokens.length === 0
        ? "1"
        : tokens
            .map(
              (_, index) =>
                `(CASE WHEN c.content ILIKE $${index + 1} THEN 1 ELSE 0 END)`,
            )
            .join(" + ");
    rows = await prisma.$queryRawUnsafe<RawChunkRow[]>(
      `
      SELECT
        c.id,
        c.content,
        c."chunkIndex",
        c."articleId",
        c."documentId",
        a.title AS "articleTitle",
        a.slug AS "articleSlug",
        d.title AS "documentTitle"
      FROM "DocumentChunk" c
      LEFT JOIN "Article" a ON a.id = c."articleId"
      LEFT JOIN "Document" d ON d.id = c."documentId"
      WHERE ${sourceFilter}
        AND (
          (${likeClauses.join(" OR ")})
          OR ${tagMatchSql(tokens)}
        )
      ORDER BY (${scoreSql}) DESC, c."chunkIndex" ASC
      LIMIT ${limit}
      `,
      ...params,
    );
  }

  const articleIds = rows.map((row) => row.articleId).filter((id): id is string => Boolean(id));
  const documentIds = rows.map((row) => row.documentId).filter((id): id is string => Boolean(id));
  const [articleAudienceMap, documentAudienceMap] = await Promise.all([
    loadAudienceMap("ARTICLE", articleIds),
    loadAudienceMap("DOCUMENT", documentIds),
  ]);

  const candidates = rows.map((row) => {
    const moduleKey = row.articleId ? ("news" as const) : ("documents" as const);
    const targetGroups = row.articleId
      ? (articleAudienceMap.get(row.articleId) ?? [])
      : (documentAudienceMap.get(row.documentId ?? "") ?? []);
    return {
      chunkId: row.id,
      moduleKey,
      moduleEnabled: moduleKey === "news" ? newsEnabled : documentsEnabled,
      status: "PUBLISHED" as const,
      targetGroups,
      row,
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
          title: row.articleTitle ?? "Aktualita",
          href: `/aktuality/${row.articleSlug}`,
          moduleKey: "news" as const,
          status: "PUBLISHED" as const,
          targetGroups: item.targetGroups,
        };
      }
      return {
        chunkId: row.id,
        content: row.content,
        chunkIndex: row.chunkIndex,
        articleId: null,
        documentId: row.documentId,
        title: row.documentTitle ?? "Dokument",
        href: `/api/v1/documents/${row.documentId}/download`,
        moduleKey: "documents" as const,
        status: "PUBLISHED" as const,
        targetGroups: item.targetGroups,
      };
    });
}
