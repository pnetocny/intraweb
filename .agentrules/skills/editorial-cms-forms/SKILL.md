---
name: editorial-cms-forms
description: "Řídí redakční CMS, BlockNote editor, média, hierarchii stránek, lifecycle stavů, povinné čtení a formuláře s workflow. Použij při úpravách článků, dokumentů, stránek (parentId/sortOrder/isHub), BlockNote bloků a importu, /api/v1/media, koše/obnovy a formulářů. Nepoužívej pro merch e-shop, Podman infrastrukturu ani čistou úpravu design tokenů."
---

# Redakční CMS, stránky a formuláře

## Závazný zdroj pravdy

- `docs/01-architecture.md`, `docs/03-ia-and-taxonomy.md`, `docs/04-rbac-abac-matrix.md`
- `src/features/editor/`, `src/features/news/`, `src/features/pages/`, `src/features/documents/`, `src/features/forms/`, `src/features/media/`, `src/features/admin/`
- `.agentrules/rules/10-ui-design.md`, `.agentrules/rules/20-security-permissions.md`

## Postup

1. U každé redakční mutace (článek, dokument, stránka, formulář) ověř `requireUser`, příslušný `ModuleConfig`, `EditorPermission` (`canCreate`/`canEdit`/`canPublish`/`canDelete`/`canManage`/`canMarkMandatory`/`canViewReceipts`) a ABAC (`canPreviewContent`).
2. Obsah BlockNote validuj přes `validateBlockNoteContent()` (`src/lib/blocknote-content.ts`) — povolené typy bloků, sémantické barvy z allowlistu, bezpečné URL (`isSafeContentUrl` bez `javascript:`/`data:`/`vbscript:`/`//`). Média v těle navazuj přes `validateAndAttachBodyMedia()`.
3. U životního cyklu obsahu (`DRAFT` / `PUBLISHED` / `ARCHIVED` / koš `deletedAt`) používej `lifecycleDatesForStatus()` (`src/lib/content-lifecycle.ts`), aby seděly `publishedAt` a `archivedAt`.
4. U hierarchie stránek (`Page`) vždy ověř `validatePageParent()` proti self-parentu a cyklům libovolné hloubky (`wouldCreatePageCycle`), a zkontroluj, že nedostupný rodič/rozcestník neunikne do čtenářského stromu ani postranního menu.
5. U formulářů (`FormDefinition` / `FormSubmission`) validuj schémata polí (`src/features/forms/form-schema.ts`, včetně `rating_scale` a `semantic_differential`), dodrž anonymizaci při `isAnonymous: true` v přehledu i CSV, a pro mutaci workflow (`PATCH .../submissions/[submissionId]`) vyžaduj zápisové oprávnění (`canEdit`/`canManage`), nikoli pouhé `canView`.
6. Po každé redakční změně spusť revalidaci (`src/lib/revalidate-portal.ts`) a synchronizaci RAG indexu (`syncArticleIndexSafe` / `syncDocumentIndexSafe`), případně smazání chunků při přesunu do koše nebo archivaci.
7. Trvalé smazání z koše (`purge`) smí provést pouze `ADMIN`; při trvalém smazání ukliď i přidružené `ContentAudience`, `MediaAsset` a soubory v `UPLOAD_DIR`.

## Tvrdé hranice

POVINNÉ:

- Fail-closed `EditorPermission` odděleně pro `news`, `documents`, `pages`, `forms`.
- Sanitizace všech URL a barev v BlockNote i při importu `.md` / `.docx` (`src/lib/blocknote-import.ts`).
- Obrázky z `/api/v1/media` pouze JPEG/PNG/WebP s kontrolou magic bytes, uložené mimo `public/` a servírované s `CSP: default-src 'none'; sandbox` a ABAC kontrolou.
- Zákaz úniku identity respondenta u anonymního formuláře (UI, API, CSV, Slack).
- České popisky stavů a editoru (včetně lokalizovaného BlockNote slovníku).

ZAKÁZÁNO:

- Povolit změnu `workflowStatus`/`assignedToId`/`internalNote` formuláře na základě read-only `forms.canView`.
- Povolit cyklus v hierarchii stránek (`A → B → C → A`) nebo self-parent.
- Trvalé smazání z koše rolí `EDITOR` nebo `USER`.
- Ponechat RAG chunky u archivovaného, konceptového nebo smazaného obsahu.
- Exportovat `storagePath` v API odpovědích nebo CSV exportech.

## Typické pasti

- Nevalidovaný `categoryId` nebo `id` mimo UUID před Prisma dotazem způsobí HTTP 500 místo 404/422.
- Smazání/přesun rodičovské stránky musí vyřešit potomky (přesun nebo rekurzivní akce), jinak vzniknou osiřelé podstránky.
- Přidání nového bloku v `editor-schema.tsx` vyžaduje souběžnou aktualizaci `BlockNoteRenderer.tsx`, `validateBlockNoteContent()` i RAG extraktoru `extractArticleText()`.
- `updateDocument` by neměl zbytečně ztrácet RAG index při úpravě metadat; nezapomeň aktualizovat `title`/`description`.

## Ověření před dokončením

- [ ] `EditorPermission` správně rozlišuje read (`canView`) a write (`canEdit`/`canPublish`/`canDelete`/`canManage`)
- [ ] Validace bloků, URL, médií a anonymního režimu formuláře funguje fail-closed
- [ ] Hierarchie stránek blokuje self-parent i víceúrovňové cykly
- [ ] Koš/obnova/archivace synchronizují RAG chunky a volají `revalidatePath`
- [ ] `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`

## Kdy se zastavit a zeptat uživatele

- Požadavek mění rozsah oprávnění `EDITOR` oproti `docs/04` (např. export `ReadReceipt`, purge koše).
- Nový typ formulářového pole nebo nový BlockNote blok vyžaduje změnu DB schématu nebo RAG chování.
- Změna hloubky stromu `Stránky` vyžaduje úpravu pravidla max 2 úrovní v `docs/03`.
