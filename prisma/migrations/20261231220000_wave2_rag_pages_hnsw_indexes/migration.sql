-- Vlna 2: RAG pro statické stránky (Page), HNSW pgvector index a chybějící výkonnostní indexy.
-- Zachovává všechny ruční SQL objekty (DashboardLayout_*_uidx, DocumentChunk_*_uidx,
-- MerchProductVariant_product_size_color_key, MerchOrder_*_idx, MerchOrderItem_variantId_idx a CHECK omezení).

-- 1. DocumentChunk.pageId + FK + index + parciální unikát + rozšířený CHECK constraint
ALTER TABLE "DocumentChunk" ADD COLUMN "pageId" UUID;

CREATE INDEX "DocumentChunk_pageId_idx" ON "DocumentChunk"("pageId");

ALTER TABLE "DocumentChunk"
  ADD CONSTRAINT "DocumentChunk_pageId_fkey"
  FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "DocumentChunk_pageId_chunkIndex_uidx"
  ON "DocumentChunk" ("pageId", "chunkIndex")
  WHERE "pageId" IS NOT NULL;

ALTER TABLE "DocumentChunk" DROP CONSTRAINT "DocumentChunk_one_source_chk";

ALTER TABLE "DocumentChunk"
  ADD CONSTRAINT "DocumentChunk_one_source_chk" CHECK (
    (
      CASE WHEN "documentId" IS NOT NULL THEN 1 ELSE 0 END +
      CASE WHEN "articleId" IS NOT NULL THEN 1 ELSE 0 END +
      CASE WHEN "pageId" IS NOT NULL THEN 1 ELSE 0 END
    ) = 1
  );

-- 2. pgvector HNSW index pro cosine vzdálenost na DocumentChunk.embedding (pgvector 1.0.0)
CREATE INDEX "DocumentChunk_embedding_hnsw_idx"
  ON "DocumentChunk" USING hnsw ("embedding" vector_cosine_ops);

-- 3. Chybějící výkonnostní indexy na horkých sloupcích (#26)
CREATE INDEX "Article_status_deletedAt_publishedAt_idx" ON "Article"("status", "deletedAt", "publishedAt");
CREATE INDEX "Article_isMandatory_status_deletedAt_idx" ON "Article"("isMandatory", "status", "deletedAt");
CREATE INDEX "Article_categoryId_idx" ON "Article"("categoryId");
CREATE INDEX "Article_authorId_idx" ON "Article"("authorId");

CREATE INDEX "Document_status_deletedAt_idx" ON "Document"("status", "deletedAt");
CREATE INDEX "Document_categoryId_idx" ON "Document"("categoryId");
CREATE INDEX "Document_uploadedById_idx" ON "Document"("uploadedById");

CREATE INDEX "Page_status_deletedAt_idx" ON "Page"("status", "deletedAt");
CREATE INDEX "Page_authorId_idx" ON "Page"("authorId");

CREATE INDEX "FormDefinition_status_deletedAt_idx" ON "FormDefinition"("status", "deletedAt");
CREATE INDEX "FormDefinition_authorId_idx" ON "FormDefinition"("authorId");

CREATE INDEX "MerchCreditLedger_orderId_idx" ON "MerchCreditLedger"("orderId");
CREATE INDEX "MerchOrder_userId_createdAt_idx" ON "MerchOrder"("userId", "createdAt");
CREATE INDEX "MerchOrderItem_orderId_idx" ON "MerchOrderItem"("orderId");
CREATE INDEX "MerchOrderItem_productId_idx" ON "MerchOrderItem"("productId");
