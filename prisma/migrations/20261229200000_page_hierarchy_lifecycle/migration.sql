-- Hierarchie stránek a životní datumy obsahu.

ALTER TABLE "Article"
ADD COLUMN "archivedAt" TIMESTAMP(3);

UPDATE "Article"
SET "archivedAt" = "updatedAt"
WHERE "status" = 'ARCHIVED' AND "archivedAt" IS NULL;

ALTER TABLE "Document"
ADD COLUMN "publishedAt" TIMESTAMP(3),
ADD COLUMN "archivedAt" TIMESTAMP(3);

UPDATE "Document"
SET "publishedAt" = COALESCE("publishedAt", "createdAt")
WHERE "status" = 'PUBLISHED' AND "publishedAt" IS NULL;

UPDATE "Document"
SET "archivedAt" = "updatedAt"
WHERE "status" = 'ARCHIVED' AND "archivedAt" IS NULL;

ALTER TABLE "Page"
ADD COLUMN "parentId" UUID,
ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "isHub" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "archivedAt" TIMESTAMP(3);

UPDATE "Page"
SET "archivedAt" = "updatedAt"
WHERE "status" = 'ARCHIVED' AND "archivedAt" IS NULL;

ALTER TABLE "Page"
ADD CONSTRAINT "Page_parentId_fkey"
FOREIGN KEY ("parentId") REFERENCES "Page"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Page_parentId_sortOrder_idx" ON "Page"("parentId", "sortOrder");

ALTER TABLE "FormDefinition"
ADD COLUMN "publishedAt" TIMESTAMP(3),
ADD COLUMN "archivedAt" TIMESTAMP(3);

UPDATE "FormDefinition"
SET "publishedAt" = COALESCE("publishedAt", "createdAt")
WHERE "status" = 'PUBLISHED' AND "publishedAt" IS NULL;

UPDATE "FormDefinition"
SET "archivedAt" = "updatedAt"
WHERE "status" = 'ARCHIVED' AND "archivedAt" IS NULL;
