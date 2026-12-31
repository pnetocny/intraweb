-- AlterTable
ALTER TABLE "User"
  ADD COLUMN "hideReadNewsOnHome" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "SiteSettings"
  ADD COLUMN "homeHeroMediaId" UUID,
  ADD COLUMN "homeHeroHeightPx" INTEGER,
  ADD COLUMN "homeHeroPosition" TEXT,
  ADD COLUMN "homeHeroAlt" TEXT,
  ADD COLUMN "homeHeroTitle" TEXT,
  ADD COLUMN "homeHeroSubtitle" TEXT;

-- AlterTable
ALTER TABLE "Page"
  ADD COLUMN "heroMediaId" UUID,
  ADD COLUMN "heroHeightPx" INTEGER,
  ADD COLUMN "heroPosition" TEXT,
  ADD COLUMN "heroAlt" TEXT;

-- CreateTable
CREATE TABLE "ArticleRead" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "articleId" UUID NOT NULL,
    "articleVersion" INTEGER NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleRead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ArticleRead_userId_articleId_articleVersion_key" ON "ArticleRead"("userId", "articleId", "articleVersion");

-- CreateIndex
CREATE INDEX "ArticleRead_userId_readAt_idx" ON "ArticleRead"("userId", "readAt");

-- CreateIndex
CREATE INDEX "ArticleRead_articleId_idx" ON "ArticleRead"("articleId");

-- AddForeignKey
ALTER TABLE "ArticleRead" ADD CONSTRAINT "ArticleRead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleRead" ADD CONSTRAINT "ArticleRead_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;
