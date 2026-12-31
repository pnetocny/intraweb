import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { formatGeminiErrorCzech, GeminiConfigError } from "@/lib/adapters/gemini";
import { sanitizeIntegrationText } from "@/lib/adapters/sanitize";
import { RagExtractError } from "@/lib/rag/extract";
import { reindexArticle, reindexDocument, reindexPage } from "@/lib/rag/index-item";
import { deleteOrphanChunks } from "@/lib/rag/store";

export type ReindexSummary = {
  articlesIndexed: number;
  documentsIndexed: number;
  pagesIndexed: number;
  articlesSkipped: number;
  documentsSkipped: number;
  pagesSkipped: number;
  errors: Array<{ entityType: "Article" | "Document" | "Page"; entityId: string; message: string }>;
};

export function sanitizeReindexError(error: unknown): string {
  if (error instanceof RagExtractError) {
    return sanitizeIntegrationText(error.message).slice(0, 240);
  }
  if (error instanceof GeminiConfigError) {
    return formatGeminiErrorCzech(error).slice(0, 240);
  }
  if (error instanceof Error && error.message) {
    const firstLine = error.message.split(/\r?\n/, 1)[0] ?? "";
    const withoutUrls = firstLine.replace(/https?:\/\/\S+/gi, "[url]");
    if (/402|429|resource_exhausted|quota|prepayment|api_key_invalid|permission_denied/i.test(withoutUrls)) {
      return formatGeminiErrorCzech(error).slice(0, 240);
    }
    return sanitizeIntegrationText(withoutUrls).slice(0, 240) || "Neznámá chyba reindexace.";
  }
  return "Neznámá chyba reindexace.";
}

export async function reindexAllPublishedContent(actorId?: string | null): Promise<ReindexSummary> {
  const summary: ReindexSummary = {
    articlesIndexed: 0,
    documentsIndexed: 0,
    pagesIndexed: 0,
    articlesSkipped: 0,
    documentsSkipped: 0,
    pagesSkipped: 0,
    errors: [],
  };

  const articles = await prisma.article.findMany({
    where: { deletedAt: null },
    select: { id: true },
  });
  for (const article of articles) {
    try {
      const result = await reindexArticle(article.id);
      if (result.skipped) {
        summary.articlesSkipped += 1;
      } else {
        summary.articlesIndexed += 1;
      }
    } catch (error) {
      summary.errors.push({
        entityType: "Article",
        entityId: article.id,
        message: sanitizeReindexError(error),
      });
    }
  }

  const documents = await prisma.document.findMany({
    where: { deletedAt: null },
    select: { id: true },
  });
  for (const document of documents) {
    try {
      const result = await reindexDocument(document.id);
      if (result.skipped) {
        summary.documentsSkipped += 1;
      } else {
        summary.documentsIndexed += 1;
      }
    } catch (error) {
      summary.errors.push({
        entityType: "Document",
        entityId: document.id,
        message: sanitizeReindexError(error),
      });
    }
  }

  const pages = await prisma.page.findMany({
    where: { deletedAt: null },
    select: { id: true },
  });
  for (const page of pages) {
    try {
      const result = await reindexPage(page.id);
      if (result.skipped) {
        summary.pagesSkipped += 1;
      } else {
        summary.pagesIndexed += 1;
      }
    } catch (error) {
      summary.errors.push({
        entityType: "Page",
        entityId: page.id,
        message: sanitizeReindexError(error),
      });
    }
  }

  const orphanChunksDeleted = await deleteOrphanChunks();

  await writeAuditLog({
    actorId: actorId ?? null,
    action: "RAG_REINDEX",
    entityType: "DocumentChunk",
    payload: {
      articlesIndexed: summary.articlesIndexed,
      documentsIndexed: summary.documentsIndexed,
      pagesIndexed: summary.pagesIndexed,
      errorCount: summary.errors.length,
      orphanChunksDeleted,
      note: "Indexovány publikované aktuality, dokumenty a statické stránky; formuláře (FormDefinition) do RAG indexu nepatří.",
    },
  });

  return summary;
}
