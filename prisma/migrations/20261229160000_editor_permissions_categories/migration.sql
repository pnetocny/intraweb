-- Granulární práva editorů a barva kategorie z brand tokenů.
ALTER TABLE "EditorPermission" ADD COLUMN "canMarkMandatory" BOOLEAN NOT NULL DEFAULT false;

UPDATE "EditorPermission"
SET "canMarkMandatory" = true
WHERE "moduleKey" = 'news' AND "canPublish" = true;

ALTER TABLE "Category" ADD COLUMN "colorToken" TEXT NOT NULL DEFAULT 'primary';

-- Existující editoři aktualit dosud spravovali i statické stránky přes modul news.
INSERT INTO "EditorPermission" (
  "id",
  "userId",
  "moduleKey",
  "canView",
  "canCreate",
  "canEdit",
  "canPublish",
  "canDelete",
  "canManage",
  "canMarkMandatory"
)
SELECT
  gen_random_uuid(),
  "userId",
  'pages',
  "canView",
  "canCreate",
  "canEdit",
  "canPublish",
  "canDelete",
  "canManage",
  false
FROM "EditorPermission" AS news_perm
WHERE news_perm."moduleKey" = 'news'
  AND NOT EXISTS (
    SELECT 1
    FROM "EditorPermission" AS pages_perm
    WHERE pages_perm."userId" = news_perm."userId"
      AND pages_perm."moduleKey" = 'pages'
  );

-- Formuláře dosud spadaly pod práva dokumentů.
INSERT INTO "EditorPermission" (
  "id",
  "userId",
  "moduleKey",
  "canView",
  "canCreate",
  "canEdit",
  "canPublish",
  "canDelete",
  "canManage",
  "canMarkMandatory"
)
SELECT
  gen_random_uuid(),
  "userId",
  'forms',
  "canView",
  "canCreate",
  "canEdit",
  "canPublish",
  "canDelete",
  "canManage",
  false
FROM "EditorPermission" AS documents_perm
WHERE documents_perm."moduleKey" = 'documents'
  AND NOT EXISTS (
    SELECT 1
    FROM "EditorPermission" AS forms_perm
    WHERE forms_perm."userId" = documents_perm."userId"
      AND forms_perm."moduleKey" = 'forms'
  );
