---
name: rag-document-pipeline
description: "Staví RAG pipeline nad články a přílohami přes Gemini Developer API s ABAC filtrem. Použij při extrakci PDF/DOCX/XLSX/TXT, chunkování, embeddingu, DocumentChunk a chat odpovědích. Nepoužívej pro Vertex AI, bezpečnostní matici bez RAG, ani Giriton/Slack adaptéry."
---

# RAG a dokumenty

## Závazný zdroj pravdy

- `docs/01-architecture.md` (`Document`, `DocumentChunk`)
- `docs/04-rbac-abac-matrix.md` (§4 ochrana RAG)
- `docs/05-integrations-spec.md` (§5 Gemini)

## Postup

1. Přijmi jen PDF, DOCX, XLSX, TXT v limitu `MAX_UPLOAD_MB`.
2. Extrahuj text, ulož `Document` a soubor do `UPLOAD_DIR` mimo `public/`, spočítej SHA-256.
3. Rozděl na chunky, zapiš `DocumentChunk` s právě jedním zdrojem.
4. Embedding spočítej přes Gemini adaptér; dimenze musí sedět s `.env` a sloupcem vector.
5. Při dotazu nejdřív ověř modul `chatbot`, session a publikovaný stav.
6. Retrieval filtruj audience **v dotazu**. Teprve povolené chunky jdou do promptu.
7. Odpověď cituje jen povolené zdroje. Mock režim musí umět otestovat filtr bez API klíče.

## Tvrdé hranice

POVINNÉ:

- `@google/generative-ai`, modely z `GEMINI_CHAT_MODEL` a `GEMINI_EMBEDDING_MODEL`.
- Stejné `canAccessContent` jako u čtení článku/dokumentu.
- Vypnutý chatbot → UI pryč, API 404.
- `GEMINI_MODE=mock` pro vývoj bez klíče.

ZAKÁZÁNO:

- Vertex AI, `aiplatform.googleapis.com`.
- Top-k bez filtru a dodatečné „ořezání“ v UI.
- Poslat modelu draft nebo cizí audience, i když se ptá ADMIN v chatu.
- Logovat API klíč nebo celé embedding vektory.

## Typické pasti

- T3 nesmí dostat chunk z obsahu C4 (DID + Zlín).
- Příloha dědí audience dokumentu, ne oprávnění uploadera.
- Dimenze 768 vs. jiný model rozbije pgvector insert.
- Cesty uploadů na Windows vs. Linux volume; v DB ukládej relativní POSIX cestu uvnitř `UPLOAD_DIR`.
- Příloha se nesmí indexovat ani stahovat bez `canAccessContent`.

## Ověření před dokončením

- [ ] Indexují se článek i povolená příloha
- [ ] T1 dostane kontext C4, T3 ne
- [ ] Vypnutý `chatbot` vrací 404
- [ ] Žádný Vertex import v repozitáři
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`

## Kdy se zastavit a zeptat uživatele

- Chybí `GEMINI_API_KEY` a uživatel chce live odpovědi.
- Nový typ přílohy mimo PDF/DOCX/XLSX/TXT.
- Požadavek obejít audience „protože je to jen AI“.
- Změna embedding modelu mění dimenzi v produkční DB.
