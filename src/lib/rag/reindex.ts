import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { reindexArticle, reindexDocument } from "@/lib/rag/index-item";
import { deleteOrphanChunks } from "@/lib/rag/store";

export type ReindexSummary = {
  articlesIndexed: number;
  documentsIndexed: number;
  articlesSkipped: number;
  documentsSkipped: number;
  errors: Array<{ entityType: "Article" | "Document"; entityId: string; message: string }>;
};

export async function reindexAllPublishedContent(actorId?: string | null): Promise<ReindexSummary> {
  const summary: ReindexSummary = {
    articlesIndexed: 0,
    documentsIndexed: 0,
    articlesSkipped: 0,
    documentsSkipped: 0,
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
        message: error instanceof Error ? error.message : "Neznámá chyba",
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
        message: error instanceof Error ? error.message : "Neznámá chyba",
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
      errorCount: summary.errors.length,
      orphanChunksDeleted,
      note: "Statické Page a FormDefinition nejsou součástí DocumentChunk a do RAG indexu nepatří.",
    },
  });

  return summary;
}
