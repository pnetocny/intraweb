-- CreateTable
CREATE TABLE "MerchProductImage" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "storagePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "altText" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MerchProductImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MerchProductImage_productId_sortOrder_idx" ON "MerchProductImage"("productId", "sortOrder");

-- AddForeignKey
ALTER TABLE "MerchProductImage" ADD CONSTRAINT "MerchProductImage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MerchProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Migrate existing MerchProduct.imagePath into first MerchProductImage row (sortOrder = 0)
INSERT INTO "MerchProductImage" ("id", "productId", "storagePath", "mimeType", "altText", "sortOrder", "createdAt")
SELECT
    gen_random_uuid(),
    p."id",
    p."imagePath",
    CASE
        WHEN LOWER(p."imagePath") LIKE '%.png' THEN 'image/png'
        WHEN LOWER(p."imagePath") LIKE '%.webp' THEN 'image/webp'
        ELSE 'image/jpeg'
    END,
    p."name",
    0,
    p."createdAt"
FROM "MerchProduct" p
WHERE p."imagePath" IS NOT NULL
  AND BTRIM(p."imagePath") <> ''
  AND (
      LOWER(p."imagePath") LIKE '%.png'
      OR LOWER(p."imagePath") LIKE '%.jpg'
      OR LOWER(p."imagePath") LIKE '%.jpeg'
      OR LOWER(p."imagePath") LIKE '%.webp'
  );
