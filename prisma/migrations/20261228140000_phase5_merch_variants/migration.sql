-- Fáze 5: varianty merche, dynamický doplatek, snapshot kurzu.

CREATE TABLE "MerchProductVariant" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "sku" TEXT NOT NULL,
    "size" TEXT,
    "color" TEXT,
    "stock" INTEGER NOT NULL,
    "imagePath" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MerchProductVariant_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MerchProductVariant_stock_nonnegative" CHECK ("stock" >= 0)
);

CREATE UNIQUE INDEX "MerchProductVariant_sku_key" ON "MerchProductVariant"("sku");
CREATE INDEX "MerchProductVariant_productId_idx" ON "MerchProductVariant"("productId");
CREATE UNIQUE INDEX "MerchProductVariant_product_size_color_key"
  ON "MerchProductVariant" ("productId", (COALESCE("size", '')), (COALESCE("color", '')));

ALTER TABLE "MerchProductVariant"
  ADD CONSTRAINT "MerchProductVariant_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "MerchProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "MerchProductVariant" (
  "id", "productId", "sku", "size", "color", "stock", "imagePath", "isActive", "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid(),
  p."id",
  UPPER(REPLACE(p."slug", '-', '_')) || '-DEFAULT',
  NULL,
  NULL,
  GREATEST(p."stock", 0),
  p."imagePath",
  p."isActive",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "MerchProduct" p;

ALTER TABLE "MerchProduct" DROP COLUMN "cashTopUpCzk";
ALTER TABLE "MerchProduct" DROP COLUMN "stock";

ALTER TABLE "MerchOrder" ADD COLUMN "creditToCzkRateSnapshot" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "MerchOrder" ADD COLUMN "cancelledAt" TIMESTAMP(3);
ALTER TABLE "MerchOrder" ADD COLUMN "cancelledReason" TEXT;
ALTER TABLE "MerchOrder" ALTER COLUMN "creditToCzkRateSnapshot" DROP DEFAULT;

ALTER TABLE "MerchOrderItem" ADD COLUMN "variantId" UUID;
ALTER TABLE "MerchOrderItem" ADD COLUMN "selectedSize" TEXT;
ALTER TABLE "MerchOrderItem" ADD COLUMN "selectedColor" TEXT;
ALTER TABLE "MerchOrderItem" ADD COLUMN "skuSnapshot" TEXT;
ALTER TABLE "MerchOrderItem" ADD COLUMN "unitCreditPrice" INTEGER;

UPDATE "MerchOrderItem" AS item
SET
  "variantId" = variant."id",
  "skuSnapshot" = variant."sku",
  "unitCreditPrice" = item."creditPrice",
  "selectedSize" = variant."size",
  "selectedColor" = variant."color"
FROM "MerchProductVariant" AS variant
WHERE variant."productId" = item."productId";

ALTER TABLE "MerchOrderItem" ALTER COLUMN "variantId" SET NOT NULL;
ALTER TABLE "MerchOrderItem" ALTER COLUMN "skuSnapshot" SET NOT NULL;
ALTER TABLE "MerchOrderItem" ALTER COLUMN "unitCreditPrice" SET NOT NULL;
ALTER TABLE "MerchOrderItem" DROP COLUMN "creditPrice";
ALTER TABLE "MerchOrderItem" DROP COLUMN "cashTopUpCzk";
ALTER TABLE "MerchOrderItem"
  ADD CONSTRAINT "MerchOrderItem_quantity_positive" CHECK ("quantity" > 0);

CREATE INDEX "MerchOrderItem_variantId_idx" ON "MerchOrderItem"("variantId");

ALTER TABLE "MerchOrderItem"
  ADD CONSTRAINT "MerchOrderItem_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "MerchProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
