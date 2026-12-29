-- Preferovaný motiv a vypínač in-app notifikací.
ALTER TABLE "User" ADD COLUMN "themePreference" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "User" ADD COLUMN "inAppNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD CONSTRAINT "User_themePreference_check" CHECK ("themePreference" IN ('light', 'dark', 'default'));

-- Cílení rychlých odkazů.
ALTER TYPE "ContentEntityType" ADD VALUE 'QUICK_LINK';

CREATE TYPE "QuickLinkScope" AS ENUM ('GLOBAL', 'USER');

CREATE TABLE "QuickLink" (
    "id" UUID NOT NULL,
    "scope" "QuickLinkScope" NOT NULL,
    "userId" UUID,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "isForced" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuickLink_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "QuickLink_scope_owner_check" CHECK (
        ("scope" = 'GLOBAL' AND "userId" IS NULL) OR
        ("scope" = 'USER' AND "userId" IS NOT NULL AND "isForced" = false)
    )
);

CREATE TABLE "QuickLinkDismissal" (
    "userId" UUID NOT NULL,
    "quickLinkId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuickLinkDismissal_pkey" PRIMARY KEY ("userId", "quickLinkId")
);

CREATE INDEX "QuickLink_scope_sortOrder_idx" ON "QuickLink"("scope", "sortOrder");
CREATE INDEX "QuickLink_userId_idx" ON "QuickLink"("userId");
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

ALTER TABLE "QuickLink" ADD CONSTRAINT "QuickLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuickLinkDismissal" ADD CONSTRAINT "QuickLinkDismissal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuickLinkDismissal" ADD CONSTRAINT "QuickLinkDismissal_quickLinkId_fkey" FOREIGN KEY ("quickLinkId") REFERENCES "QuickLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
