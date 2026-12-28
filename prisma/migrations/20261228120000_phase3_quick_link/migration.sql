-- Dokument označený jako rychlý odkaz na dashboardu.
ALTER TABLE "Document" ADD COLUMN "isQuickLink" BOOLEAN NOT NULL DEFAULT false;
