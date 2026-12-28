import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { formatVectorLiteral } from "@/lib/adapters/gemini";
import type { TextChunk } from "@/lib/rag/chunk";

export async function replaceArticleChunks(articleId: string, chunks: TextChunk[], embeddings: number[][]): Promise<void> {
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
          ${JSON.stringify({ heading: chunk.heading, source: "article" })}::jsonb,
          NOW()
        )
      `;
    }
  });
}

export async function replaceDocumentChunks(documentId: string, chunks: TextChunk[], embeddings: number[][]): Promise<void> {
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
          ${JSON.stringify({ heading: chunk.heading, source: "document" })}::jsonb,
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
