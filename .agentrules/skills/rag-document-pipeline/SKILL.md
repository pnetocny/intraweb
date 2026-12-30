---
name: rag-document-pipeline
description: "Staví a ověřuje RAG pipeline nad články a dokumenty přes @google/genai (Gemini Developer API, vertexai: false) s ABAC pre-filtrem. Použij při extrakci PDF/DOCX/XLSX/TXT a BlockNote bloků, chunkování, embeddingu, DocumentChunk, reindexaci a chat odpovědích. Nepoužívej pro Vertex AI, bezpečnostní matici bez RAG ani Giriton/Slack adaptéry."
---

# RAG a dokumenty

## Závazný zdroj pravdy

- `docs/01-architecture.md` (`Document`, `DocumentChunk`)
- `docs/04-rbac-abac-matrix.md` (§4 ochrana RAG)
- `docs/05-integrations-spec.md` (§5 Gemini)
- `.agentrules/rules/20-security-permissions.md`

## Postup

1. Přijmi jen povolené typy dokumentů (`PDF`, `DOCX`, `XLSX`, `TXT`) v limitu `MAX_UPLOAD_MB` (s ochranou velikosti, timeoutem a limity parsování).
2. Extrahuj text (včetně názvu/popisu dokumentu a všech relevantních BlockNote bloků u článků), ulož soubor do `UPLOAD_DIR` mimo `public/` a spočítej SHA-256.
3. Rozděl na chunky a zapiš `DocumentChunk` s právě jedním zdrojem (`documentId` nebo `articleId`) a metadaty `embeddingMode`, `embeddingModel`, `embeddingDimensions`.
4. Embedding počítej přes `@google/genai` s explicitním `vertexai: false`; dimenze (`768`) musí sedět s `.env` a sloupcem `vector(768)`. V `live` režimu nesmí chyba tiše spadnout na `mock` ani vrátit 500 místo `503 INTEGRATION_UNAVAILABLE`.
5. Při dotazu nejdřív ověř modul `chatbot`, aktivní session a stav `news`/`documents` v `ModuleConfig`.
6. Retrieval filtruj audience, `status = 'PUBLISHED'`, `deletedAt IS NULL` a shodu `embeddingMode`/`embeddingModel` **přímo v SQL dotazu před `LIMIT`**, následně ještě potvrď přes `filterRagChunks()`.
7. Kontext předávej modelu **jednou** (izolovaně jako nedůvěryhodná data, nikoli duplicitně do `systemInstruction`). Odpověď cituje jen povolené zdroje.

## Tvrdé hranice

POVINNÉ:

- SDK `@google/genai` s explicitním `vertexai: false`; modely jen z `GEMINI_CHAT_MODEL` a `GEMINI_EMBEDDING_MODEL`.
- Stejné `canAccessContent(..., view: "reader")` jako u čtení článku/dokumentu (platí i pro `ADMIN`).
- Oddělení `mock` vs. `live` embeddingů podle `embeddingMode` a `embeddingModel`.
- Vypnutý `chatbot` → UI pryč, API `404 MODULE_DISABLED`.
- `GEMINI_MODE=mock` pro vývoj a testy bez API klíče.

ZAKÁZÁNO:

- Vertex AI, `@google/generative-ai`, `aiplatform.googleapis.com`.
- Top-k bez ABAC pre-filtru a dodatečné „ořezání“ až v UI.
- Poslat modelu draft, smazaný obsah, archivovaný obsah nebo cizí audience (ani pro `ADMIN`).
- Duplicitní vkládání RAG chunků do `systemInstruction` i uživatelské zprávy současně.
- Logovat `GEMINI_API_KEY` nebo celé embedding vektory.

## Typické pasti

- T3 nesmí dostat chunk z obsahu C4 (`DID` + `ZLIN_ZA_DVOREM`).
- Chybějící pgvector index (HNSW/IVFFlat) nebo `ORDER BY CASE WHEN ...` před `<=>` způsobí plný sekvenční sken tabulky.
- Změna/přesun kategorie nebo štítku bez reindexace zanechá v `DocumentChunk` zastaralá metadata.
- Chybějící extrakce bloků `file`/`video`/`audio` nebo vynechání `Document.title`/`description` zhorší nalezitelnost.
- V `Dockerfile` musí mít stage spouštějící `scripts/reindex-rag.ts` zkopírované všechny importy z `src/lib/rag/**`.

## Ověření před dokončením

- [ ] Indexují se článek (všechny podporované bloky) i dokument (včetně názvu a extrahovaného textu)
- [ ] T1 dostane kontext C4, T3 ne; `ADMIN` nedostane draft ani cizí audience
- [ ] `live` režim izoluje `embeddingMode = 'live'` a při selhání vrací `503` (nespadne na `mock`)
- [ ] Vypnutý `chatbot` vrací 404
- [ ] Žádný Vertex ani `@google/generative-ai` import v repozitáři
- [ ] `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`

## Kdy se zastavit a zeptat uživatele

- Chybí `GEMINI_API_KEY` a uživatel vyžaduje ověření live modelů.
- Nový typ přílohy mimo PDF/DOCX/XLSX/TXT (např. `.md`).
- Změna `GEMINI_EMBEDDING_MODEL` mění dimenzi vektoru v produkční DB (nutná migrace + plná reindexace).
- Požadavek obejít audience v AI chatu.
