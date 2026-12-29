-- Editor může kontrolovat potvrzení povinného čtení u aktualit.
ALTER TABLE "EditorPermission" ADD COLUMN "canViewReceipts" BOOLEAN NOT NULL DEFAULT false;
