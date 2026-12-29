-- Životní cyklus merch produktů a archivace objednávek.
CREATE TYPE "MerchProductStatus" AS ENUM ('ACTIVE', 'DRAFT', 'ARCHIVED');

ALTER TABLE "MerchProduct"
ADD COLUMN "status" "MerchProductStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN "deletedAt" TIMESTAMP(3);

UPDATE "MerchProduct"
SET "status" = CASE
  WHEN "isActive" = true THEN 'ACTIVE'::"MerchProductStatus"
  ELSE 'DRAFT'::"MerchProductStatus"
END;

ALTER TABLE "MerchProduct" DROP COLUMN "isActive";

CREATE INDEX "MerchProduct_status_deletedAt_idx" ON "MerchProduct"("status", "deletedAt");

ALTER TABLE "MerchOrder"
ADD COLUMN "archivedAt" TIMESTAMP(3);

CREATE INDEX "MerchOrder_archivedAt_idx" ON "MerchOrder"("archivedAt");
CREATE INDEX "MerchOrder_status_archivedAt_idx" ON "MerchOrder"("status", "archivedAt");
