import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { formatVectorLiteral, getGeminiMode, readEmbeddingDimensions } from "@/lib/adapters/gemini";
import type { TextChunk } from "@/lib/rag/chunk";
import { taxonomyMetadata, type RagTaxonomy } from "@/lib/rag/taxonomy";

function embeddingMetadata(heading: string | null, source: "article" | "document", taxonomy: RagTaxonomy) {
  const embeddingMode = getGeminiMode();
  const embeddingModel =
    embeddingMode === "live" ? (process.env.GEMINI_EMBEDDING_MODEL?.trim() ?? "") : "mock-sha256";
  if (embeddingMode === "live" && !embeddingModel) {
    throw new Error("GEMINI_MODE=live vyžaduje GEMINI_EMBEDDING_MODEL pro metadata chunku.");
  }
  return {
    heading,
    source,
    embeddingMode,
    embeddingModel,
    embeddingDimensions: readEmbeddingDimensions(),
    ...taxonomyMetadata(taxonomy),
  };
}

const EMPTY_TAXONOMY: RagTaxonomy = { categorySlug: null, categoryName: null, tags: [] };

export async function replaceArticleChunks(
  articleId: string,
  chunks: TextChunk[],
  embeddings: number[][],
  taxonomy: RagTaxonomy = EMPTY_TAXONOMY,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.documentChunk.deleteMany({ where: { articleId } });
    for (let index = 0; index < chunks.length; index += 1) {
      const chunk = chunks[index]!;
      const embedding = embeddings[index];
      if (!embedding) {
        throw new Error("Chybí embedding pro chunk článku.");
      }
      const id = randomUUID();
      await tx.$executeRaw`
        INSERT INTO "DocumentChunk" ("id", "documentId", "articleId", "chunkIndex", "content", "tokenCount", "embedding", "metadata", "createdAt")
        VALUES (
          ${id}::uuid,
          NULL,
          ${articleId}::uuid,
          ${chunk.chunkIndex},
          ${chunk.content},
          ${chunk.tokenCount},
          ${formatVectorLiteral(embedding)}::vector,
          ${JSON.stringify(embeddingMetadata(chunk.heading, "article", taxonomy))}::jsonb,
          NOW()
        )
      `;
    }
  });
}

export async function replaceDocumentChunks(
  documentId: string,
  chunks: TextChunk[],
  embeddings: number[][],
  taxonomy: RagTaxonomy = EMPTY_TAXONOMY,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.documentChunk.deleteMany({ where: { documentId } });
    for (let index = 0; index < chunks.length; index += 1) {
      const chunk = chunks[index]!;
      const embedding = embeddings[index];
      if (!embedding) {
        throw new Error("Chybí embedding pro chunk dokumentu.");
      }
      const id = randomUUID();
      await tx.$executeRaw`
        INSERT INTO "DocumentChunk" ("id", "documentId", "articleId", "chunkIndex", "content", "tokenCount", "embedding", "metadata", "createdAt")
        VALUES (
          ${id}::uuid,
          ${documentId}::uuid,
          NULL,
          ${chunk.chunkIndex},
          ${chunk.content},
          ${chunk.tokenCount},
          ${formatVectorLiteral(embedding)}::vector,
          ${JSON.stringify(embeddingMetadata(chunk.heading, "document", taxonomy))}::jsonb,
          NOW()
        )
      `;
    }
  });
}

export async function deleteArticleChunks(articleId: string): Promise<void> {
  await prisma.documentChunk.deleteMany({ where: { articleId } });
}

export async function deleteDocumentChunks(documentId: string): Promise<void> {
  await prisma.documentChunk.deleteMany({ where: { documentId } });
}

export async function deleteOrphanChunks(): Promise<number> {
  const result = await prisma.$executeRaw`
    DELETE FROM "DocumentChunk" c
    WHERE (
      c."articleId" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM "Article" a
        WHERE a.id = c."articleId"
          AND a."deletedAt" IS NULL
          AND a.status = 'PUBLISHED'
      )
    )
    OR (
      c."documentId" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM "Document" d
        WHERE d.id = c."documentId"
          AND d."deletedAt" IS NULL
          AND d.status = 'PUBLISHED'
      )
    )
  `;
  return Number(result);
}
