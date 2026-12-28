-- Unikátní AD object id (více NULL hodnot PostgreSQL povolí).
CREATE UNIQUE INDEX "User_adObjectId_key" ON "User"("adObjectId");

-- Částečné unikátní indexy chunků: jeden chunkIndex na dokument nebo článek.
CREATE UNIQUE INDEX "DocumentChunk_documentId_chunkIndex_uidx"
  ON "DocumentChunk" ("documentId", "chunkIndex")
  WHERE "documentId" IS NOT NULL;

CREATE UNIQUE INDEX "DocumentChunk_articleId_chunkIndex_uidx"
  ON "DocumentChunk" ("articleId", "chunkIndex")
  WHERE "articleId" IS NOT NULL;
