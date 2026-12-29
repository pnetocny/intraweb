-- Workflow formulářů, anonymní režim a stavy zpracování odpovědí.
CREATE TYPE "FormWorkflowStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'RESOLVED', 'REJECTED');

ALTER TABLE "FormDefinition"
ADD COLUMN "workflowConfig" JSONB NOT NULL DEFAULT '{"isAnonymous":false,"allowMultipleSubmissions":true,"confirmationMessage":"Formulář byl odeslán.","notifyUserIds":[],"notifySlack":false}';

ALTER TABLE "FormSubmission"
ADD COLUMN "workflowStatus" "FormWorkflowStatus" NOT NULL DEFAULT 'NEW',
ADD COLUMN "assignedToId" UUID,
ADD COLUMN "internalNote" TEXT,
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "FormSubmission"
ADD CONSTRAINT "FormSubmission_assignedToId_fkey"
FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "FormSubmission_formId_createdAt_idx" ON "FormSubmission"("formId", "createdAt");
CREATE INDEX "FormSubmission_formId_userId_idx" ON "FormSubmission"("formId", "userId");
CREATE INDEX "FormSubmission_assignedToId_idx" ON "FormSubmission"("assignedToId");
