import { prisma } from "@/lib/db";
import { getGeminiAdapter } from "@/lib/adapters/gemini";
import { readStoredFile } from "@/lib/uploads";
import { chunkText } from "@/lib/rag/chunk";
import { extractArticleText, extractDocumentText, extractPageText } from "@/lib/rag/extract";
import {
  deleteArticleChunks,
  deleteDocumentChunks,
  deletePageChunks,
  replaceArticleChunks,
  replaceDocumentChunks,
  replacePageChunks,
} from "@/lib/rag/store";
import { appendTaxonomyToContent, type RagTaxonomy } from "@/lib/rag/taxonomy";

async function embedChunks(contents: string[]): Promise<number[][]> {
  if (contents.length === 0) {
    return [];
  }
  return getGeminiAdapter().embed(contents, "document");
}

function withTaxonomyChunks(text: string, taxonomy: RagTaxonomy) {
  return chunkText(appendTaxonomyToContent(text, taxonomy));
}

export function composeDocumentIndexText(input: {
  title: string;
  description?: string | null;
  fileName: string;
  extractedText: string;
}): string {
  const headerParts = [
    input.title.trim(),
    input.description?.trim() ? input.description.trim() : "",
    input.fileName.trim() ? `Soubor: ${input.fileName.trim()}` : "",
  ].filter(Boolean);
  return [...headerParts, input.extractedText.trim()].filter(Boolean).join("\n\n");
}

export async function reindexArticle(articleId: string): Promise<{ indexed: number; skipped: boolean }> {
  const article = await prisma.article.findUnique({
    where: { id: articleId },
    include: {
      category: { select: { slug: true, name: true } },
      tags: { include: { tag: { select: { slug: true, name: true } } } },
    },
  });
  if (!article || article.deletedAt || article.status !== "PUBLISHED") {
    await deleteArticleChunks(articleId);
    return { indexed: 0, skipped: true };
  }

  const taxonomy: RagTaxonomy = {
    categorySlug: article.category.slug,
    categoryName: article.category.name,
    tags: article.tags.map((row) => ({ slug: row.tag.slug, name: row.tag.name })),
  };
  const text = extractArticleText({
    title: article.title,
    perex: article.perex,
    body: article.body,
  });
  const chunks = withTaxonomyChunks(text, taxonomy);
  const embeddings = await embedChunks(chunks.map((chunk) => chunk.content));
  await replaceArticleChunks(article.id, chunks, embeddings, taxonomy);
  return { indexed: chunks.length, skipped: false };
}

export async function reindexDocument(documentId: string): Promise<{ indexed: number; skipped: boolean }> {
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: {
      category: { select: { slug: true, name: true } },
      tags: { include: { tag: { select: { slug: true, name: true } } } },
    },
  });
  if (!document || document.deletedAt || document.status !== "PUBLISHED") {
    await deleteDocumentChunks(documentId);
    return { indexed: 0, skipped: true };
  }

  const bytes = await readStoredFile(document.storagePath);
  if (!bytes) {
    throw new Error("Soubor dokumentu v úložišti chybí.");
  }
  const taxonomy: RagTaxonomy = {
    categorySlug: document.category.slug,
    categoryName: document.category.name,
    tags: document.tags.map((row) => ({ slug: row.tag.slug, name: row.tag.name })),
  };
  const extractedText = await extractDocumentText({
    fileName: document.fileName,
    mimeType: document.mimeType,
    bytes,
  });
  const fullText = composeDocumentIndexText({
    title: document.title,
    description: document.description,
    fileName: document.fileName,
    extractedText,
  });
  const chunks = withTaxonomyChunks(fullText, taxonomy);
  const embeddings = await embedChunks(chunks.map((chunk) => chunk.content));
  await replaceDocumentChunks(document.id, chunks, embeddings, taxonomy);
  return { indexed: chunks.length, skipped: false };
}

export async function reindexPage(pageId: string): Promise<{ indexed: number; skipped: boolean }> {
  const page = await prisma.page.findUnique({
    where: { id: pageId },
    select: {
      id: true,
      title: true,
      body: true,
      status: true,
      deletedAt: true,
    },
  });
  if (!page || page.deletedAt || page.status !== "PUBLISHED") {
    await deletePageChunks(pageId);
    return { indexed: 0, skipped: true };
  }

  const text = extractPageText({
    title: page.title,
    body: page.body,
  });
  const chunks = chunkText(text);
  const embeddings = await embedChunks(chunks.map((chunk) => chunk.content));
  await replacePageChunks(page.id, chunks, embeddings);
  return { indexed: chunks.length, skipped: false };
}
