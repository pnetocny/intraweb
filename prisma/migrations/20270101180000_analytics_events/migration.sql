-- CreateEnum
CREATE TYPE "AnalyticsEventType" AS ENUM ('PAGE_VIEW', 'PAGE_LEAVE', 'CLICK', 'SEARCH', 'CHAT_QUERY', 'DOC_OPEN', 'DOC_DOWNLOAD');

-- CreateTable
CREATE TABLE "AnalyticsEvent" (
    "id" UUID NOT NULL,
    "eventType" "AnalyticsEventType" NOT NULL,
    "sessionHash" TEXT NOT NULL,
    "userId" UUID,
    "path" TEXT NOT NULL,
    "referrerPath" TEXT,
    "targetLabel" TEXT,
    "targetType" TEXT,
    "durationSeconds" INTEGER,
    "resultCount" INTEGER,
    "deviceType" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AnalyticsEvent_createdAt_eventType_idx" ON "AnalyticsEvent"("createdAt", "eventType");

-- CreateIndex
CREATE INDEX "AnalyticsEvent_path_createdAt_idx" ON "AnalyticsEvent"("path", "createdAt");

-- CreateIndex
CREATE INDEX "AnalyticsEvent_eventType_createdAt_resultCount_idx" ON "AnalyticsEvent"("eventType", "createdAt", "resultCount");

-- CreateIndex
CREATE INDEX "AnalyticsEvent_sessionHash_createdAt_idx" ON "AnalyticsEvent"("sessionHash", "createdAt");

-- CreateIndex
CREATE INDEX "AnalyticsEvent_userId_createdAt_idx" ON "AnalyticsEvent"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "AnalyticsEvent" ADD CONSTRAINT "AnalyticsEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
