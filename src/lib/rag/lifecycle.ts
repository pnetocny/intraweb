import { writeAuditLog } from "@/lib/audit";
import { sanitizeIntegrationError } from "@/lib/adapters/sanitize";
import { reindexArticle, reindexDocument, reindexPage } from "@/lib/rag/index-item";
import { deleteArticleChunks, deleteDocumentChunks, deletePageChunks } from "@/lib/rag/store";

export async function syncArticleIndexSafe(articleId: string, actorId?: string | null): Promise<void> {
  try {
    await reindexArticle(articleId);
  } catch (error) {
    const message = sanitizeIntegrationError(error);
    console.error("RAG reindexace článku selhala:", message);
    try {
      await writeAuditLog({
        actorId: actorId ?? null,
        action: "RAG_ARTICLE_REINDEX_FAILED",
        entityType: "Article",
        entityId: articleId,
        payload: { message },
      });
    } catch {
      // Audit nesmí zvrátit uložení článku.
    }
  }
}

export async function syncDocumentIndexSafe(documentId: string, actorId?: string | null): Promise<void> {
  try {
    await reindexDocument(documentId);
  } catch (error) {
    const message = sanitizeIntegrationError(error);
    console.error("RAG reindexace dokumentu selhala:", message);
    try {
      await writeAuditLog({
        actorId: actorId ?? null,
        action: "RAG_DOCUMENT_REINDEX_FAILED",
        entityType: "Document",
        entityId: documentId,
        payload: { message },
      });
    } catch {
      // Audit nesmí zvrátit uložení dokumentu.
    }
  }
}

export async function syncPageIndexSafe(pageId: string, actorId?: string | null): Promise<void> {
  try {
    await reindexPage(pageId);
  } catch (error) {
    const message = sanitizeIntegrationError(error);
    console.error("RAG reindexace stránky selhala:", message);
    try {
      await writeAuditLog({
        actorId: actorId ?? null,
        action: "RAG_PAGE_REINDEX_FAILED",
        entityType: "Page",
        entityId: pageId,
        payload: { message },
      });
    } catch {
      // Audit nesmí zvrátit uložení stránky.
    }
  }
}

export async function removeArticleIndexSafe(articleId: string): Promise<void> {
  try {
    await deleteArticleChunks(articleId);
  } catch (error) {
    console.error("Smazání RAG chunků článku selhalo:", sanitizeIntegrationError(error));
  }
}

export async function removeDocumentIndexSafe(documentId: string): Promise<void> {
  try {
    await deleteDocumentChunks(documentId);
  } catch (error) {
    console.error("Smazání RAG chunků dokumentu selhalo:", sanitizeIntegrationError(error));
  }
}

export async function removePageIndexSafe(pageId: string): Promise<void> {
  try {
    await deletePageChunks(pageId);
  } catch (error) {
    console.error("Smazání RAG chunků stránky selhalo:", sanitizeIntegrationError(error));
  }
}
