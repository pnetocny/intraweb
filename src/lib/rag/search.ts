import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { loadAudienceMap } from "@/lib/audience";
import { isModuleEnabled, isPagesModuleEnabled } from "@/lib/modules";
import { filterRagChunks, type AccessGroup, type AccessUser } from "@/lib/permissions";
import { getGeminiAdapter, getGeminiMode, formatVectorLiteral } from "@/lib/adapters/gemini";
import { getMaxContextChunks, getRagMinSimilarity, RAG_MAX_QUERY_CHARS } from "@/lib/rag/limits";
import { parseTagSlugs } from "@/lib/tag-query";

export type RagEntityType = "PAGE" | "ARTICLE" | "DOCUMENT";

export type RagSearchHit = {
  chunkId: string;
  content: string;
  chunkIndex: number;
  articleId: string | null;
  documentId: string | null;
  pageId: string | null;
  entityType: RagEntityType;
  title: string;
  href: string;
  sourceLabel: "Aktualita" | "Dokument" | "Stránka";
  moduleKey: "news" | "documents" | "pages";
  status: "PUBLISHED";
  targetGroups: AccessGroup[];
  publishedAt: Date | null;
  updatedAt: Date | null;
  fileName: string | null;
  similarity: number;
  rankScore: number;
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
  articlePublishedAt: Date | null;
  articleUpdatedAt: Date | null;
  documentTitle: string | null;
  documentFileName: string | null;
  documentPublishedAt: Date | null;
  documentUpdatedAt: Date | null;
  pageTitle: string | null;
  pageSlug: string | null;
  pagePublishedAt: Date | null;
  pageUpdatedAt: Date | null;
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
  "kdo",
  "kdy",
  "kolik",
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
  "proc",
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

const FOLLOW_UP_PREFIX_RE =
  /^(?:a|ale|i|co|jak|kdy|kde|kdo|proc|kolik|jaky|jaka|jake|ktery|ktera|ktere|taky|take|jeste|jinak)\b/i;
const FOLLOW_UP_PRONOUN_RE =
  /(?:^|\s)(?:to|toho|tom|tomu|tim|tam|oni|jejich|jeho|jeji|tento|tato|toto|tyto|tech|nim|ni|nem|tady|tehdy|vic|vice|podrobneji|detail\w*)(?=\s|$)/i;

/**
 * Při krátkém nebo navazujícím dotazu („A kdy to bylo?“) spojí dotaz s předchozí otázkou uživatele
 * v aktuální konverzaci, aby vektorové i lexikální RAG vyhledávání našlo správné podklady.
 */
export function buildContextualSearchQuery(
  currentQuery: string,
  history?: ReadonlyArray<{ role: "user" | "assistant"; content: string }>,
): string {
  const trimmed = currentQuery.trim();
  if (!trimmed || !history || history.length === 0) {
    return trimmed;
  }

  const priorUserMessages = history
    .filter((item) => item.role === "user")
    .map((item) => item.content.trim())
    .filter((content) => content.length > 0);
  if (priorUserMessages.length === 0) {
    return trimmed;
  }

  const normalized = stripDiacritics(trimmed);
  const meaningfulCount = tokenizeQueryNormalized(trimmed).filter((token) => !QUERY_STOPWORDS.has(token)).length;
  const isShortOrReferential =
    trimmed.length <= 80 ||
    meaningfulCount <= 3 ||
    FOLLOW_UP_PREFIX_RE.test(normalized) ||
    FOLLOW_UP_PRONOUN_RE.test(normalized);

  if (!isShortOrReferential) {
    return trimmed;
  }

  const lastUser = priorUserMessages[priorUserMessages.length - 1]!;
  const previousUser =
    priorUserMessages.length >= 2 && lastUser.length <= 60
      ? priorUserMessages[priorUserMessages.length - 2]!
      : null;

  const contextParts = previousUser ? [previousUser.slice(0, 220), lastUser.slice(0, 220)] : [lastUser.slice(0, 320)];
  const combined = `${contextParts.join(" ")} ${trimmed}`.replace(/\s+/g, " ").trim();
  return combined.length <= RAG_MAX_QUERY_CHARS ? combined : combined.slice(0, RAG_MAX_QUERY_CHARS);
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

const STANDING_INFO_QUERY_RE =
  /(?:pobock|sidl|kancelar|lokalit|adres|kontakt|benefit|stravenk|multisport|dovolen|home\s*office|pravidl|smernic|onboarding|novack|provozni|telefon|e-?mail|oddeleni|diviz|organizac|struktur|parkovan|helpdesk|vpn|heslo|bozp|kredit|merch|kolik|kde\b|jake\b)/i;

const HISTORICAL_QUERY_RE =
  /(?:historie|historick|archiv|minul[ey]|lonsk|driv[eě]|tehdy|vyrocni\s+zprav)/i;

const YEAR_IN_TEXT_RE = /(?<!\d)(20\d{2})(?!\d)/g;

export function extractYearsFromLabel(text: string): number[] {
  const years: number[] = [];
  for (const match of text.matchAll(YEAR_IN_TEXT_RE)) {
    const year = Number(match[1]);
    if (Number.isInteger(year) && year >= 2000 && year <= 2099) {
      years.push(year);
    }
  }
  return years;
}

export function isStandingInfoQuery(query: string): boolean {
  return STANDING_INFO_QUERY_RE.test(stripDiacritics(query));
}

export function queryAsksAboutYearOrHistory(query: string): {
  asksHistory: boolean;
  explicitYears: Set<number>;
} {
  const normalized = stripDiacritics(query);
  const explicitYears = new Set(extractYearsFromLabel(normalized));
  const asksHistory = explicitYears.size > 0 || HISTORICAL_QUERY_RE.test(normalized);
  return { asksHistory, explicitYears };
}

export type RerankCandidateInput<T> = {
  item: T;
  entityType: RagEntityType;
  title: string;
  fileName?: string | null;
  content: string;
  metadata?: unknown;
  publishedAt: Date | null;
  updatedAt: Date | null;
  chunkIndex: number;
  similarity: number;
};

export type RerankedCandidate<T> = RerankCandidateInput<T> & {
  rankScore: number;
};

const MAX_RECENCY_BOOST = 0.04;
const STANDING_PAGE_BOOST = 0.03;
const OUTDATED_DOC_PENALTY_PER_YEAR = 0.025;
const OUTDATED_DOC_PENALTY_MAX = 0.085;
const MIN_RELATIVE_RECENCY_SPAN_MS = 30 * 86_400_000;

function toTimestampMs(value: Date | null | undefined): number | null {
  if (!value) {
    return null;
  }
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Aplikuje původní práh `minSimilarity` výhradně na nezvýšenou `similarity`,
 * a až nad vyhovujícími kandidáty spočítá mírný recency + source-type reranking.
 */
export function rerankRagCandidates<T>(input: {
  candidates: ReadonlyArray<RerankCandidateInput<T>>;
  query: string;
  mode: "mock" | "live";
  minSimilarity: number;
  limit: number;
  now?: Date;
}): Array<RerankedCandidate<T>> {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const currentYear = now.getFullYear();
  const tokens = tokenizeQueryNormalized(input.query);
  const standingQuery = isStandingInfoQuery(input.query);
  const { asksHistory, explicitYears } = queryAsksAboutYearOrHistory(input.query);

  // 1. Práh RAG_MIN_SIMILARITY se VŽDY aplikuje na původní similarity (bez jakýchkoli bonusů).
  const passing = input.candidates.filter((candidate) => candidate.similarity >= input.minSimilarity);
  if (passing.length === 0) {
    return [];
  }

  // Zjisti explicitní rok v názvu/souboru dokumentu (např. Vyrocni_zprava_2024_web.pdf -> 2024).
  const docMaxYears = passing.map((candidate) => {
    if (candidate.entityType !== "DOCUMENT") {
      return null;
    }
    const years = extractYearsFromLabel(`${candidate.title} ${candidate.fileName ?? ""}`);
    return years.length > 0 ? Math.max(...years) : null;
  });

  // Efektivní čas obsahu: u dokumentů se starým rokem v názvu zastropujeme datum koncem daného roku,
  // aby hromadný re-upload staré výroční zprávy nevypadal novější než aktuální stránka nebo novější zpráva.
  const effectiveTimestamps = passing.map((candidate, index) => {
    const rawTs = toTimestampMs(candidate.updatedAt ?? candidate.publishedAt);
    const docYear = docMaxYears[index];
    if (docYear !== null && docYear < currentYear) {
      const yearEndMs = Date.UTC(docYear, 11, 31, 23, 59, 59);
      return rawTs !== null ? Math.min(rawTs, yearEndMs) : yearEndMs;
    }
    return rawTs;
  });

  const validTimestamps = effectiveTimestamps.filter((ms): ms is number => ms !== null);
  const minTs = validTimestamps.length > 0 ? Math.min(...validTimestamps) : null;
  const maxTs = validTimestamps.length > 0 ? Math.max(...validTimestamps) : null;

  // Nejnovější dostupný rok obsahu mezi relevantními kandidáty (živá stránka / nedatovaný dokument = currentYear).
  const candidateContentYears = passing.map((candidate, index) => {
    const docYear = docMaxYears[index];
    if (docYear !== null && docYear < currentYear) {
      return docYear;
    }
    const ts = effectiveTimestamps[index];
    return ts !== null ? Math.min(currentYear, new Date(ts).getUTCFullYear()) : currentYear;
  });
  const newestAvailableYear = Math.max(...candidateContentYears);

  return passing
    .map((candidate, index): RerankedCandidate<T> => {
      const taxonomyBoost = hasTaxonomyTokenBoost(candidate.metadata, tokens) ? 0.03 : 0;
      const numericBoost =
        input.mode === "live" ? postAnnLexicalBoost(candidate.title, candidate.content, tokens) : 0;

      // Mírný bonus za aktuálnost (až +0.04: 0..0.025 absolutní stáří + 0..0.015 relativně s minimálním rozpětím 30 dnů)
      let recencyBoost = 0;
      const ts = effectiveTimestamps[index] ?? null;
      if (ts !== null) {
        const ageDays = Math.max(0, (nowMs - ts) / 86_400_000);
        const absolutePart = 0.025 * Math.exp(-ageDays / 365);
        const spanMs =
          minTs !== null && maxTs !== null ? Math.max(maxTs - minTs, MIN_RELATIVE_RECENCY_SPAN_MS) : 0;
        const relativePart =
          minTs !== null && maxTs !== null && maxTs > minTs && spanMs > 0
            ? ((ts - minTs) / spanMs) * 0.015
            : 0;
        recencyBoost = Math.min(MAX_RECENCY_BOOST, absolutePart + relativePart);
      }

      // Bonus pro živé statické stránky u stálých informací (pobočky, benefity, kontakty apod.)
      const sourceTypeBoost =
        candidate.entityType === "PAGE" && standingQuery && !asksHistory ? STANDING_PAGE_BOOST : 0;

      // Odstupňovaná penalizace pro dokumenty se starším rokem v názvu (např. 2024 vs. aktuální stránka / 2025),
      // pokud se uživatel neptá na daný historický rok a v kandidátech existuje novější zdroj.
      let outdatedYearPenalty = 0;
      const docYear = docMaxYears[index];
      if (
        !asksHistory &&
        docYear !== null &&
        docYear < currentYear &&
        !explicitYears.has(docYear) &&
        docYear < newestAvailableYear
      ) {
        const yearLag = newestAvailableYear - docYear;
        outdatedYearPenalty = Math.min(OUTDATED_DOC_PENALTY_MAX, yearLag * OUTDATED_DOC_PENALTY_PER_YEAR);
      }

      const rankScore = Number(
        (
          candidate.similarity +
          taxonomyBoost +
          numericBoost +
          recencyBoost +
          sourceTypeBoost -
          outdatedYearPenalty
        ).toFixed(6),
      );

      return {
        ...candidate,
        rankScore,
      };
    })
    .sort((left, right) => {
      const diff = right.rankScore - left.rankScore;
      if (Math.abs(diff) > 1e-6) {
        return diff;
      }
      return right.similarity - left.similarity || left.chunkIndex - right.chunkIndex;
    })
    .slice(0, input.limit);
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
    const mainRows = await prisma.$queryRaw<RawChunkRow[]>(Prisma.sql`
      SELECT
        c.id,
        c.content,
        c."chunkIndex",
        c."articleId",
        c."documentId",
        c."pageId",
        a.title AS "articleTitle",
        a.slug AS "articleSlug",
        a."publishedAt" AS "articlePublishedAt",
        a."updatedAt" AS "articleUpdatedAt",
        d.title AS "documentTitle",
        d."fileName" AS "documentFileName",
        d."publishedAt" AS "documentPublishedAt",
        d."updatedAt" AS "documentUpdatedAt",
        p.title AS "pageTitle",
        p.slug AS "pageSlug",
        p."publishedAt" AS "pagePublishedAt",
        p."updatedAt" AS "pageUpdatedAt",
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

    // Doplňkový čistý HNSW dotaz nad živými stránkami (PAGE), aby rozsáhlé PDF archivy nevytlačily aktuální stránky z poolu kandidátů.
    // Práh RAG_MIN_SIMILARITY se dál aplikuje přísně na původní cosine similarity.
    const pageRows =
      pagesEnabled && tagSlugs.length === 0
        ? await prisma.$queryRaw<RawChunkRow[]>(Prisma.sql`
            SELECT
              c.id,
              c.content,
              c."chunkIndex",
              c."articleId",
              c."documentId",
              c."pageId",
              NULL::text AS "articleTitle",
              NULL::text AS "articleSlug",
              NULL::timestamptz AS "articlePublishedAt",
              NULL::timestamptz AS "articleUpdatedAt",
              NULL::text AS "documentTitle",
              NULL::text AS "documentFileName",
              NULL::timestamptz AS "documentPublishedAt",
              NULL::timestamptz AS "documentUpdatedAt",
              p.title AS "pageTitle",
              p.slug AS "pageSlug",
              p."publishedAt" AS "pagePublishedAt",
              p."updatedAt" AS "pageUpdatedAt",
              (1 - (c.embedding <=> ${vectorLiteral}::vector))::double precision AS similarity,
              c.metadata
            FROM "DocumentChunk" c
            INNER JOIN "Page" p ON p.id = c."pageId"
            WHERE p.status = 'PUBLISHED'
              AND p."deletedAt" IS NULL
              AND ${pageAudience}
              AND c.embedding IS NOT NULL
              AND c.metadata->>'embeddingMode' = 'live'
              AND c.metadata->>'embeddingModel' = ${liveEmbeddingModel}
            ORDER BY c.embedding <=> ${vectorLiteral}::vector ASC
            LIMIT ${Math.min(limit, 8)}
          `)
        : [];

    const seenRowIds = new Set<string>();
    rows = [];
    for (const row of [...mainRows, ...pageRows]) {
      if (!seenRowIds.has(row.id)) {
        seenRowIds.add(row.id);
        rows.push(row);
      }
    }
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
        a."publishedAt" AS "articlePublishedAt",
        a."updatedAt" AS "articleUpdatedAt",
        d.title AS "documentTitle",
        d."fileName" AS "documentFileName",
        d."publishedAt" AS "documentPublishedAt",
        d."updatedAt" AS "documentUpdatedAt",
        p.title AS "pageTitle",
        p.slug AS "pageSlug",
        p."publishedAt" AS "pagePublishedAt",
        p."updatedAt" AS "pageUpdatedAt",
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

  const rerankInputs: Array<RerankCandidateInput<RawChunkRow>> = rows.map((row) => {
    const entityType: RagEntityType = row.articleId
      ? "ARTICLE"
      : row.pageId
        ? "PAGE"
        : "DOCUMENT";
    const title = row.articleTitle ?? row.documentTitle ?? row.pageTitle ?? "";
    const publishedAt =
      row.articleId
        ? row.articlePublishedAt
        : row.pageId
          ? row.pagePublishedAt
          : row.documentPublishedAt;
    const updatedAt =
      row.articleId
        ? row.articleUpdatedAt
        : row.pageId
          ? row.pageUpdatedAt
          : row.documentUpdatedAt;
    const fileName = row.documentId ? row.documentFileName : null;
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
    return {
      item: row,
      entityType,
      title,
      fileName,
      content: row.content,
      metadata: row.metadata,
      publishedAt,
      updatedAt,
      chunkIndex: row.chunkIndex,
      similarity,
    };
  });

  const scoredRows = rerankRagCandidates({
    candidates: rerankInputs,
    query: input.query,
    mode,
    minSimilarity,
    limit,
  });

  if (scoredRows.length === 0) {
    return [];
  }

  const articleIds = scoredRows
    .map((entry) => entry.item.articleId)
    .filter((id): id is string => Boolean(id));
  const documentIds = scoredRows
    .map((entry) => entry.item.documentId)
    .filter((id): id is string => Boolean(id));
  const pageIds = scoredRows
    .map((entry) => entry.item.pageId)
    .filter((id): id is string => Boolean(id));

  const [articleAudienceMap, documentAudienceMap, pageAudienceMap] = await Promise.all([
    loadAudienceMap("ARTICLE", articleIds),
    loadAudienceMap("DOCUMENT", documentIds),
    loadAudienceMap("PAGE", pageIds),
  ]);

  const candidates = scoredRows.map((entry) => {
    const row = entry.item;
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
      entityType: entry.entityType,
      publishedAt: entry.publishedAt,
      updatedAt: entry.updatedAt,
      fileName: entry.fileName ?? null,
      similarity: entry.similarity,
      rankScore: entry.rankScore,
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
          entityType: "ARTICLE" as const,
          title: row.articleTitle ?? "Aktualita",
          href: `/aktuality/${row.articleSlug}`,
          sourceLabel: "Aktualita" as const,
          moduleKey: "news" as const,
          status: "PUBLISHED" as const,
          targetGroups: item.targetGroups,
          publishedAt: item.publishedAt,
          updatedAt: item.updatedAt,
          fileName: null,
          similarity: item.similarity,
          rankScore: item.rankScore,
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
          entityType: "PAGE" as const,
          title: row.pageTitle ?? "Stránka",
          href: `/stranky/${row.pageSlug}`,
          sourceLabel: "Stránka" as const,
          moduleKey: "pages" as const,
          status: "PUBLISHED" as const,
          targetGroups: item.targetGroups,
          publishedAt: item.publishedAt,
          updatedAt: item.updatedAt,
          fileName: null,
          similarity: item.similarity,
          rankScore: item.rankScore,
        };
      }
      return {
        chunkId: row.id,
        content: row.content,
        chunkIndex: row.chunkIndex,
        articleId: null,
        documentId: row.documentId,
        pageId: null,
        entityType: "DOCUMENT" as const,
        title: row.documentTitle ?? "Dokument",
        href: `/api/v1/documents/${row.documentId}/download`,
        sourceLabel: "Dokument" as const,
        moduleKey: "documents" as const,
        status: "PUBLISHED" as const,
        targetGroups: item.targetGroups,
        publishedAt: item.publishedAt,
        updatedAt: item.updatedAt,
        fileName: item.fileName,
        similarity: item.similarity,
        rankScore: item.rankScore,
      };
    });
}

/**
 * Lokální ABAC-filtrované vyhledání přesného telefonního čísla (9 číslic bez mezer) nebo e-mailu
 * přímo v PostgreSQL DocumentChunk bez odeslání kontaktu do Gemini Embeddings API.
 * Používá se jako fallback, když kontaktní údaj neodpovídá žádnému aktivnímu uživateli v Lidé
 * (např. obecná recepce nebo nouzová linka na stránce pobočky).
 */
export async function searchRagChunksByContactLiteral(input: {
  user: AccessUser;
  phones: readonly string[];
  emails: readonly string[];
  tagSlugs?: string[];
}): Promise<RagSearchHit[]> {
  if (input.phones.length === 0 && input.emails.length === 0) {
    return [];
  }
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

  const matchClauses: Prisma.Sql[] = [];
  for (const phone of input.phones) {
    if (/^[2-9]\d{8}$/.test(phone)) {
      const pattern = `%${escapeLikePattern(phone)}%`;
      matchClauses.push(
        Prisma.sql`regexp_replace(c.content, '[^0-9]', '', 'g') LIKE ${pattern} ESCAPE '\\'`,
      );
    }
  }
  for (const email of input.emails) {
    const clean = email.trim().toLowerCase();
    if (clean.includes("@")) {
      const pattern = `%${escapeLikePattern(clean)}%`;
      matchClauses.push(Prisma.sql`lower(c.content) LIKE ${pattern} ESCAPE '\\'`);
    }
  }
  if (matchClauses.length === 0) {
    return [];
  }

  const mode = getGeminiMode();
  const liveEmbeddingModel = (process.env.GEMINI_EMBEDDING_MODEL ?? "").trim();
  const embeddingFilter =
    mode === "live"
      ? Prisma.sql`AND c.metadata->>'embeddingMode' = 'live' AND c.metadata->>'embeddingModel' = ${liveEmbeddingModel}`
      : Prisma.sql``;

  const limit = getMaxContextChunks();
  const rows = await prisma.$queryRaw<RawChunkRow[]>(Prisma.sql`
    SELECT
      c.id,
      c.content,
      c."chunkIndex",
      c."articleId",
      c."documentId",
      c."pageId",
      a.title AS "articleTitle",
      a.slug AS "articleSlug",
      a."publishedAt" AS "articlePublishedAt",
      a."updatedAt" AS "articleUpdatedAt",
      d.title AS "documentTitle",
      d."fileName" AS "documentFileName",
      d."publishedAt" AS "documentPublishedAt",
      d."updatedAt" AS "documentUpdatedAt",
      p.title AS "pageTitle",
      p.slug AS "pageSlug",
      p."publishedAt" AS "pagePublishedAt",
      p."updatedAt" AS "pageUpdatedAt",
      0.92::double precision AS similarity,
      c.metadata
    FROM "DocumentChunk" c
    LEFT JOIN "Article" a ON a.id = c."articleId"
    LEFT JOIN "Document" d ON d.id = c."documentId"
    LEFT JOIN "Page" p ON p.id = c."pageId"
    WHERE ${sourceFilter}
      ${embeddingFilter}
      AND (${Prisma.join(matchClauses, " OR ")})
    ORDER BY COALESCE(p."updatedAt", a."updatedAt", d."updatedAt") DESC NULLS LAST, c."chunkIndex" ASC
    LIMIT ${limit}
  `);

  if (rows.length === 0) {
    return [];
  }

  const articleIds = rows.map((r) => r.articleId).filter((id): id is string => Boolean(id));
  const documentIds = rows.map((r) => r.documentId).filter((id): id is string => Boolean(id));
  const pageIds = rows.map((r) => r.pageId).filter((id): id is string => Boolean(id));

  const [articleAudienceMap, documentAudienceMap, pageAudienceMap] = await Promise.all([
    loadAudienceMap("ARTICLE", articleIds),
    loadAudienceMap("DOCUMENT", documentIds),
    loadAudienceMap("PAGE", pageIds),
  ]);

  const candidates = rows.map((row) => {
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
    const entityType: RagEntityType = row.articleId
      ? "ARTICLE"
      : row.pageId
        ? "PAGE"
        : "DOCUMENT";
    return {
      chunkId: row.id,
      moduleKey,
      moduleEnabled,
      status: "PUBLISHED" as const,
      targetGroups,
      row,
      entityType,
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
          entityType: "ARTICLE" as const,
          title: row.articleTitle ?? "Aktualita",
          href: `/aktuality/${row.articleSlug}`,
          sourceLabel: "Aktualita" as const,
          moduleKey: "news" as const,
          status: "PUBLISHED" as const,
          targetGroups: item.targetGroups,
          publishedAt: row.articlePublishedAt,
          updatedAt: row.articleUpdatedAt,
          fileName: null,
          similarity: 0.92,
          rankScore: 0.95,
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
          entityType: "PAGE" as const,
          title: row.pageTitle ?? "Stránka",
          href: `/stranky/${row.pageSlug}`,
          sourceLabel: "Stránka" as const,
          moduleKey: "pages" as const,
          status: "PUBLISHED" as const,
          targetGroups: item.targetGroups,
          publishedAt: row.pagePublishedAt,
          updatedAt: row.pageUpdatedAt,
          fileName: null,
          similarity: 0.92,
          rankScore: 0.98,
        };
      }
      return {
        chunkId: row.id,
        content: row.content,
        chunkIndex: row.chunkIndex,
        articleId: null,
        documentId: row.documentId,
        pageId: null,
        entityType: "DOCUMENT" as const,
        title: row.documentTitle ?? "Dokument",
        href: `/api/v1/documents/${row.documentId}/download`,
        sourceLabel: "Dokument" as const,
        moduleKey: "documents" as const,
        status: "PUBLISHED" as const,
        targetGroups: item.targetGroups,
        publishedAt: row.documentPublishedAt,
        updatedAt: row.documentUpdatedAt,
        fileName: row.documentFileName,
        similarity: 0.92,
        rankScore: 0.93,
      };
    });
}
