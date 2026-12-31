ALTER TABLE "MerchCreditLedger" ADD COLUMN "importBatchId" UUID;

CREATE INDEX "MerchCreditLedger_importBatchId_idx" ON "MerchCreditLedger"("importBatchId");

CREATE INDEX "MerchCreditLedger_userId_createdAt_idx" ON "MerchCreditLedger"("userId", "createdAt");

CREATE UNIQUE INDEX "MerchCreditLedger_importBatchId_userId_key" ON "MerchCreditLedger"("importBatchId", "userId");
