import { prisma } from "@/lib/db";
import { getGeminiAdapter } from "@/lib/adapters/gemini";
import { readStoredFile } from "@/lib/uploads";
import { chunkText } from "@/lib/rag/chunk";
import { extractArticleText, extractDocumentText } from "@/lib/rag/extract";
import {
  deleteArticleChunks,
  deleteDocumentChunks,
  replaceArticleChunks,
  replaceDocumentChunks,
} from "@/lib/rag/store";

async function embedChunks(contents: string[]): Promise<number[][]> {
  if (contents.length === 0) {
    return [];
  }
  return getGeminiAdapter().embed(contents, "document");
}

export async function reindexArticle(articleId: string): Promise<{ indexed: number; skipped: boolean }> {
  const article = await prisma.article.findUnique({ where: { id: articleId } });
  if (!article || article.deletedAt || article.status !== "PUBLISHED") {
    await deleteArticleChunks(articleId);
    return { indexed: 0, skipped: true };
  }

  const text = extractArticleText({
    title: article.title,
    perex: article.perex,
    body: article.body,
  });
  const chunks = chunkText(text);
  const embeddings = await embedChunks(chunks.map((chunk) => chunk.content));
  await replaceArticleChunks(article.id, chunks, embeddings);
  return { indexed: chunks.length, skipped: false };
}

export async function reindexDocument(documentId: string): Promise<{ indexed: number; skipped: boolean }> {
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document || document.deletedAt || document.status !== "PUBLISHED") {
    await deleteDocumentChunks(documentId);
    return { indexed: 0, skipped: true };
  }

  const bytes = await readStoredFile(document.storagePath);
  if (!bytes) {
    throw new Error("Soubor dokumentu v úložišti chybí.");
  }
  const text = await extractDocumentText({
    fileName: document.fileName,
    mimeType: document.mimeType,
    bytes,
  });
  const chunks = chunkText(text);
  const embeddings = await embedChunks(chunks.map((chunk) => chunk.content));
  await replaceDocumentChunks(document.id, chunks, embeddings);
  return { indexed: chunks.length, skipped: false };
}
