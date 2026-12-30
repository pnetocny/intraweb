-- AlterTable
ALTER TABLE "MerchProduct" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- Backfill sequential sortOrder for existing products
WITH ordered AS (
    SELECT "id", (ROW_NUMBER() OVER (ORDER BY "name" ASC, "createdAt" ASC) * 10) AS seq
    FROM "MerchProduct"
)
UPDATE "MerchProduct" p
SET "sortOrder" = ordered.seq
FROM ordered
WHERE p."id" = ordered."id";

-- CreateIndex
CREATE INDEX "MerchProduct_sortOrder_idx" ON "MerchProduct"("sortOrder");
