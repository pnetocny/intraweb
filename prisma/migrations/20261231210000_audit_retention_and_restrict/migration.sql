-- AlterTable
ALTER TABLE "SiteSettings"
  ADD COLUMN "retentionReadReceiptMonths" INTEGER NOT NULL DEFAULT 60,
  ADD COLUMN "retentionFormSubmissionMonths" INTEGER NOT NULL DEFAULT 60,
  ADD COLUMN "retentionMerchMonths" INTEGER NOT NULL DEFAULT 120,
  ADD COLUMN "retentionAuditLogMonths" INTEGER NOT NULL DEFAULT 36;

-- DropForeignKey
ALTER TABLE "ReadReceipt" DROP CONSTRAINT "ReadReceipt_userId_fkey";

-- DropForeignKey
ALTER TABLE "FormSubmission" DROP CONSTRAINT "FormSubmission_userId_fkey";

-- DropForeignKey
ALTER TABLE "MerchCreditLedger" DROP CONSTRAINT "MerchCreditLedger_userId_fkey";

-- DropForeignKey
ALTER TABLE "MerchOrder" DROP CONSTRAINT "MerchOrder_userId_fkey";

-- AddForeignKey
ALTER TABLE "ReadReceipt" ADD CONSTRAINT "ReadReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormSubmission" ADD CONSTRAINT "FormSubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MerchCreditLedger" ADD CONSTRAINT "MerchCreditLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MerchOrder" ADD CONSTRAINT "MerchOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "ReadReceipt_articleId_articleVersion_idx" ON "ReadReceipt"("articleId", "articleVersion");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_idx" ON "AuditLog"("actorId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");
