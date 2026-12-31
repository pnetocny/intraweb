-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('IMAGE', 'VIDEO');

-- AlterTable
ALTER TABLE "Article"
  ADD COLUMN "coverVideoMediaId" UUID;

-- AlterTable
ALTER TABLE "MediaAsset"
  ADD COLUMN "kind" "MediaKind" NOT NULL DEFAULT 'IMAGE',
  ADD COLUMN "durationSeconds" DOUBLE PRECISION;
