# Diagnostika repozitáře `intraweb` — 2026-12-30

**Typ kontroly:** Read-only statická diagnostika před přechodem z Cursoru na VS Code + Antigravity.  
**Stav repozitáře:** větev `master`, `HEAD = d17463f` (tag `v0.5.0-pages-lifecycle`, předchozí tagy `v0.4.0-editorial-ux`, `v0.3.0-ux-polish`, `v0.1.0-mvp`), čistý pracovní strom (`git status --short` bez změn).  
**Stack:** Next.js `16.5.3` (`cacheComponents: true`, `partialPrefetching: true`, `output: "standalone"`), React `19.3.1`, TypeScript `5.9.3` (strict), Tailwind CSS `4.3.5` (`@tailwindcss/turbopack`), shadcn `4.24.1` nad `@base-ui/react` `1.10.0`, Prisma `7.10.1` + `@prisma/adapter-pg`, NextAuth `5.0.0-beta.32`, BlockNote `0.59.0`, `@google/genai` `3.12.0`, Vitest `5.1.2` (Vite `8.4.6`).  
**Rozsah ověření:** Všechny nálezy jsou ověřeny přímým čtením souborů a statickou analýzou. Hodnoty ze souboru `.env` nebyly čteny ani vypisovány. Oblasti vyžadující běžící databázi, externí live API nebo cílový RHEL server jsou výslovně označeny jako **„Neověřeno staticky“**.

---

## Souhrnná tabulka nálezů (seřazeno podle závažnosti)

| # | Závažnost | Oblast | Nález | Soubor a řádky |
|---|---|---|---|---|
| 1 | **KRITICKÉ** | Kontejner / Seed & RAG | `Dockerfile` (`runner` i `migrator`) nekopíruje `src/lib/group-remap.ts`, `src/lib/group-catalog.ts`, `src/lib/rag/reindex.ts` ani závislosti `seed-demo-content.ts` — dokumentované příkazy `seed.prod.ts`, `seed.ts` i `scripts/reindex-rag.ts` v kontejneru spadnou | `Dockerfile:40-56, 82-90`, `prisma/seed.prod.ts:5`, `scripts/reindex-rag.ts:2`, `deploy/DEPLOYMENT_RHEL_PODMAN.md:72, 77` |
| 2 | **KRITICKÉ** | Seed prod / ADFS | Bootstrap deadlock prvního `ADMIN`: `seed.prod.ts` a runbook čekají, že se admin nejprve přihlásí přes ADFS, ale `completeAdfsLogin()` neexistující účty v tabulce `User` zamítá (žádný auto-provisioning) | `prisma/seed.prod.ts:118`, `deploy/DEPLOYMENT_RHEL_PODMAN.md:77`, `src/lib/adapters/adfs/index.ts:222-229` |
| 3 | **KRITICKÉ** | Testy | 55 ze 79 API rout nemá žádný přímý HTTP test a chybí testy souběžnosti (race conditions) pro merch objednávky/kredity/sklad (`stock = 1`, double-spend) | `tests/*.test.ts`, `src/app/api/v1/**`, `src/features/merch/merch-orders.ts` |
| 4 | **VYSOKÉ** | Bezpečnost (XSS) | Stored XSS přes upload `.svg` v merchi bez magic-byte validace a inline servírování `image/svg+xml` bez `Content-Security-Policy: sandbox` a bez `Content-Disposition: attachment` | `src/features/merch/merch-uploads.ts:6-13, 53-72`, `src/app/api/v1/merch/products/[id]/image/route.ts:32-41` |
| 5 | **VYSOKÉ** | Bezpečnost (Headers) | Chybí globální CSP a bezpečnostní HTTP hlavičky (`Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`) | `next.config.ts:1-27`, `src/proxy.ts:22-37` |
| 6 | **VYSOKÉ** | Bezpečnost (RBAC) | Eskalace oprávnění: `PATCH /api/v1/forms/[id]/submissions/[submissionId]` ověřuje jen `canViewFormResponses()` — editor s read-only `forms.canView` (nebo autor bez aktivního oprávnění) může měnit `workflowStatus`, `assignedToId` a `internalNote` | `src/app/api/v1/forms/[id]/submissions/[submissionId]/route.ts:36-46`, `src/features/forms/form-results.ts:204-216`, `src/features/forms/form-service.ts:15-27` |
| 7 | **VYSOKÉ** | Bezpečnost / Docs drift | CSV export `ReadReceipt` přes `GET /api/v1/mandatory-reads/[id]/export` je povolen i roli `EDITOR` (s `news.canManage`/`canViewReceipts` nebo autorovi článku), v přímém rozporu s `docs/03`, `docs/04`, `docs/06` („CSV export jen ADMIN“) | `src/app/api/v1/mandatory-reads/[id]/export/route.ts:7-39`, `src/lib/permissions.ts:183-192`, `docs/04-rbac-abac-matrix.md:27, 155` |
| 8 | **VYSOKÉ** | RAG & Gemini | Duplicitní vkládání RAG kontextu v `live` režimu — text chunků se posílá 2× (do `systemInstruction` i do uživatelské zprávy), což zdvojnásobuje tokeny a oslabuje prompt-injection izolaci | `src/lib/rag/chat.ts:110-117`, `src/lib/adapters/gemini/live.ts:99-117` |
| 9 | **VYSOKÉ** | RAG & Gemini | `liveGeminiAdapter.embed()` nemá `try/catch` (vrací HTTP 500 místo 503 `INTEGRATION_UNAVAILABLE`), volá embeddingy sériově po 1 chunku bez batchingu a bez 1× retry, a používá ruční textový prefix místo `config.taskType`; `reindex.ts` ukládá surové `error.message` bez sanitizace | `src/lib/adapters/gemini/live.ts:44-52, 68-89`, `src/app/api/v1/chat/route.ts:66-70`, `src/lib/rag/reindex.ts:34-40, 53-59` |
| 10 | **VYSOKÉ** | DB / RAG výkon | Chybí pgvector index (HNSW nebo IVFFlat) na `DocumentChunk.embedding` (rozpor s `docs/01:194`); navíc `ORDER BY CASE WHEN ...` v `rag/search.ts` znemožňuje využití ANN indexu | `prisma/schema.prisma:404-419`, `prisma/migrations/**`, `src/lib/rag/search.ts:243, 259-261` |
| 11 | **VYSOKÉ** | RAG / Extrakce | Chybí timeout, limit stran PDF, limit řádků XLSX a ochrana proti zip-bomb u PDF/DOCX/XLSX; `XLSX.read` blokuje event loop synchronně a upload/update/reindex dokumentů běží synchronně v HTTP requestu | `src/lib/rag/extract.ts:88-158`, `src/features/documents/document-service.ts:206, 292`, `src/app/api/v1/chatbot/reindex/route.ts:22` |
| 12 | **VYSOKÉ** | DB / Migrace | Drift `prisma/schema.prisma` vs. migrace: 3 existující indexy z migrací (`MerchOrder_archivedAt_idx`, `MerchOrder_status_archivedAt_idx`, `MerchOrderItem_variantId_idx`) chybí v `schema.prisma` — příští `migrate dev` je smaže | `prisma/migrations/20261229190000_merch_lifecycle/migration.sql:21-22`, `prisma/migrations/20261228140000_phase5_merch_variants/migration.sql:76`, `prisma/schema.prisma:468-500` |
| 13 | **VYSOKÉ** | Seed | `prisma/seed.ts` a `prisma/seed-demo-content.ts` respektují `deletedAt` jen u `Page`; u `Article`, `Document`, `FormDefinition`, `MerchProduct` a `MediaAsset` re-seed tiše obnoví smazané záznamy z koše (a smaže existující `FormSubmission`) | `prisma/seed.ts:361-373, 413-429, 560-570, 652-662, 718-741, 849-984`, `prisma/seed-demo-content.ts:105-115, 288-308, 557-619` |
| 14 | **VYSOKÉ** | RHEL Podman | Chybí FQDN názvy imagů (`docker.io/...`) v `Dockerfile`, `compose.yaml` a `deploy/compose.prod.yaml` — na RHEL 8/9 v režimu `short-name-mode="enforcing"` build/pull v neinteraktivním režimu selže | `Dockerfile:6, 11, 19, 73`, `compose.yaml:10, 29`, `deploy/compose.prod.yaml:10, 32` |
| 15 | **VYSOKÉ** | Integrace (ICS/SSRF) | ICS parser nepodporuje `RRULE`/`EXDATE`, nefiltruje `STATUS:CANCELLED` a spadne s `RangeError` na Windows `TZID` (např. z Outlook/Exchange); `fetchSafeHttps` načítá celé `arrayBuffer()` do RAM před kontrolou `maxBytes` | `src/lib/adapters/calendar/ics.ts:22-113`, `src/lib/prague-time.ts:69-85`, `src/lib/adapters/ssrf.ts:225-229` |
| 16 | **VYSOKÉ** | UI / Lokalizace | BlockNote editor nemá předaný český slovník (`dictionary`) — slash menu, placeholder a menu bloků/tabulek se zobrazují anglicky | `src/features/editor/BlockNoteEditor.tsx:52-77` |
| 17 | **VYSOKÉ** | Brand / PWA | `scripts/generate-pwa-icons.mjs` procedurálně kreslí 4 staré proužky a při spuštění přepíše skutečné ikony `MONET +` v `public/icons/icon-192.png` a `icon-512.png` | `scripts/generate-pwa-icons.mjs:31-84` |
| 18 | **VYSOKÉ** | Testy / DB | 15 integračních testů sdílí a mutuje jedinou dev/live DB (`fileParallelism: false`), bez izolované test DB; pád uprostřed testu může zanechat vypnuté moduly nebo pozměněná uživatelská data | `vitest.config.ts:8`, `tests/phase5.test.ts:116, 365`, `tests/phase6.test.ts:210-275, 313` |
| 19 | **STŘEDNÍ** | Bezpečnost (`ModuleConfig`) | Chybějící kontrola `ModuleConfig` u `/api/v1/admin/read-receipts/export` (`news`), `/api/v1/quick-links/**` (`dashboard`) a `/api/v1/media` bez `entityType` | `src/app/api/v1/admin/read-receipts/export/route.ts:8-27`, `src/app/api/v1/quick-links/route.ts:7-45`, `src/features/media/media-service.ts:155-204` |
| 20 | **STŘEDNÍ** | Bezpečnost (`UPLOAD_DIR`) | `resolveStoredFilePath()` a `resolveMerchImagePath()` nekontrolují `isPathInsidePublicDir()` (na rozdíl od `media-uploads.ts`) | `src/lib/uploads.ts:116-133`, `src/features/merch/merch-uploads.ts:34-51` |
| 21 | **STŘEDNÍ** | Bezpečnost (CSV) | Všech 6 CSV export endpointů postrádá hlavičku `X-Content-Type-Options: nosniff` (BOM, `;`, `Europe/Prague` a formula escaping jsou v pořádku) | `src/app/api/v1/{admin/read-receipts,articles,documents,forms/[id]/submissions,mandatory-reads/[id],merch/orders/export-payroll}/**/route.ts` |
| 22 | **STŘEDNÍ** | Bezpečnost (SSRF) | Slack `postWebhook()` nekontroluje `https://` ani `redirect: "manual"` a chybí `SLACK_WEBHOOK_FORM_SUBMISSION` v `SECRET_ENV_KEYS`; Giriton `live.ts` nebrání přesměrováním ani privátním IP; `ssrf.ts` má TOCTOU okno DNS rebindingu | `src/lib/adapters/slack/index.ts:103-112`, `src/lib/adapters/sanitize.ts:1-10`, `src/lib/adapters/giriton/live.ts:48-58`, `src/lib/adapters/ssrf.ts:176-201` |
| 23 | **STŘEDNÍ** | Bezpečnost / Bundle | `TopBar.tsx` staticky importuje `DevIdentitySwitcher` → testovací identity `DEV_IDENTITIES` (`t1`–`t5`) končí v produkčním klientském JS bundlu (server zůstává fail-closed) | `src/components/layout/TopBar.tsx:18, 127`, `src/components/layout/DevIdentitySwitcher.tsx:3-4` |
| 24 | **STŘEDNÍ** | RAG & Extrakce | `reindexDocument` neindexuje `title`, `description` ani `fileName`; extraktor BlockNote ignoruje bloky `file`, `video`, `audio`; nekonzistence `GroupDefinition.isActive` mezi SQL a `canAccessContent`; změna kategorie nespouští reindexaci; `$queryRawUnsafe` v `rag/search.ts` | `src/lib/rag/index-item.ts:70-83`, `src/lib/rag/extract.ts:33-86`, `src/lib/rag/search.ts:41-62, 238-301`, `src/features/taxonomy/category-service.ts:111-218` |
| 25 | **STŘEDNÍ** | Integrace | Mrtvý Redis stale fallback v Giritonu; 0 % cache hit rate v Kalendáři (`Date.now()` v ms v klíči); Google Calendar celodenní události v UTC místo `Europe/Prague`, bez stránkování a cache OAuth tokenu; `/nastaveni/integrace` je prázdný placeholder | `src/lib/adapters/giriton/index.ts:60-85`, `src/lib/adapters/calendar/index.ts:51-94`, `src/lib/adapters/calendar/google.ts:4, 80-81`, `src/app/(portal)/nastaveni/integrace/page.tsx:1-16` |
| 26 | **STŘEDNÍ** | DB / Indexy & FK | Chybějící indexy na horkých sloupcích (`Article`, `Document`, `Page`, `FormDefinition`, `ReadReceipt`, `MerchCreditLedger`, `MerchOrder`, `MerchOrderItem`); `onDelete: Cascade` na `MerchOrder`/`MerchCreditLedger`/`ReadReceipt`/`FormSubmission` → `User`; polymorfní `ContentAudience`/`MediaAsset` bez DB FK | `prisma/schema.prisma:252-500, 566-585` |
| 27 | **STŘEDNÍ** | Seed prod & dev | Opakovaný běh `seed.prod.ts` přepisuje produkční `SiteSettings`, `DashboardLayout` a deaktivované `Category`; dev guard v `seed.ts` povoluje `NODE_ENV=production` + `AUTH_MODE=DEV` (v rozporu s `isDevAuthEnabled()`) | `prisma/seed.prod.ts:51-105`, `prisma/seed.ts:16-29`, `src/lib/auth-mode.ts:11-16` |
| 28 | **STŘEDNÍ** | Kontejner / Auth / Skripty | `sessionCookieName()` kontroluje `NODE_ENV === "production"` místo HTTPS (`compose.yaml` s `NODE_ENV=production` nad HTTP rozbíjí cookie); `scripts/check-lf.sh` má POSIX pipe subshell bug (`status=1` se ztratí) a kontroluje jen `deploy/` + `scripts/`; v `.env.example` chybí `MAX_MEDIA_UPLOAD_MB` | `src/lib/current-user.ts:13-19`, `compose.yaml:65`, `scripts/check-lf.sh:29-40`, `src/lib/media-uploads.ts:24`, `.env.example` |
| 29 | **STŘEDNÍ** | Docs vs. kód | Nedokumentované funkce `v0.4.0`–`v0.5.0` a porušení limitu max 2 úrovní menu (rekurzivní strom `Stránky`), rozšířený `EditorPermission`, `FormDefinition` workflow a 11 polí, `MerchProduct.status`/`deletedAt`, `MediaAsset`, Next.js 16 `cacheComponents`, `@tailwindcss/turbopack` | `docs/01-architecture.md`, `docs/03-ia-and-taxonomy.md:3, 69`, `src/lib/navigation.ts:206-229`, `next.config.ts:5-24` |
| 30 | **STŘEDNÍ** | UI / Tmavý režim & CZ | Rozbitý dark mode v `AppearanceForm` (černé logo + nízký kontrast tlačítek), hardcoded `theme="light"` v `BlockNoteView` a `Sonner`; surové anglické role (`USER`/`EDITOR`/`ADMIN`), kódy skupin v `/profil` a surové ISO časy/akce v `/nastaveni/audit` | `src/features/admin/AppearanceForm.tsx:96-104, 142, 225`, `src/features/editor/BlockNoteEditor.tsx:70`, `src/components/ui/sonner.tsx:9`, `src/app/(portal)/profil/page.tsx:17, 33, 37`, `src/app/(portal)/nastaveni/audit/page.tsx:34-36` |
| 31 | **STŘEDNÍ** | PWA / Ikony | `apple-touch-icon` odkazuje na `icon-192.png` s průhlednými rohy (iOS černé rohy); `manifest.ts` nemá 512px ikonu s `purpose: "any"` a má hardcoded `theme_color`/`description`; podezřelý `src/app/favicon.ico` (15 086 B) vedle `icon.svg` | `src/app/layout.tsx:27-35`, `src/app/manifest.ts:10-35`, `src/app/favicon.ico` |
| 32 | **STŘEDNÍ** | Kvalita kódu / Vitest | `vitest.config.ts` spouští varování Vite 8 (`ESM syntax in a file loaded as CommonJS`) + používá CJS `__dirname`; `MerchAdmin.tsx` (1 061 ř.) a `EditorToolbar.tsx` (909 ř.) jsou monolitické komponenty; `completeAdfsLogin()` se volá 2× za jedno přihlášení | `vitest.config.ts:1-15`, `src/features/merch/MerchAdmin.tsx`, `src/features/editor/EditorToolbar.tsx`, `src/lib/auth.ts:75-97` |
| 33 | **NÍZKÉ** | Různé | Redundantní indexy v DB, `FormSubmission.updatedAt` default mismatch, chybějící `isUuid()` u 5 míst před Prisma dotazem, chybějící `secure` u cookie `intraweb-theme`, nevyužité env klíče v `.env.example`, Radix pozůstatek `data-[state=delayed-open]` v `tooltip.tsx:52`, zastaralý údaj „57 fotografií“ v `brand/README.md:8`, lokální `.next/` (2,46 GB) a staré demo soubory v `uploads/` | Viz detaily v sekcích 4–9 |

---

## 1. Drift dokumentace (`docs/01–06.md`) vs. kód

Dokumentace byla napsána pro původní Fáze 0–6 (`v0.1.0-mvp`), ale po vydání `v0.3.0-ux-polish`, `v0.4.0-editorial-ux` a `v0.5.0-pages-lifecycle` vznikl systematický drift v těchto oblastech:

### 1.1 Bezpečnostní a oprávněňový drift
- **[VYSOKÉ] CSV export `ReadReceipt` pro `EDITOR`:** `docs/04-rbac-abac-matrix.md:27, 155`, `docs/03-ia-and-taxonomy.md:65, 141` a `docs/06-build-plan.md:107` zakazují export `ReadReceipt` roli `EDITOR`. Kód přidal `GET /api/v1/mandatory-reads/[id]/export` (`src/app/api/v1/mandatory-reads/[id]/export/route.ts:7-39`), který přes `canViewMandatoryReadArticle()` (`src/lib/permissions.ts:183-192`) povoluje CSV export i editorům s `news.canManage`/`news.canViewReceipts` nebo autorovi článku. Je nutné rozhodnout, zda jde o záměrnou změnu specifikace (pak aktualizovat `docs/03`, `docs/04`, `docs/06`), nebo o nechtěné rozšíření.
- **[STŘEDNÍ] Rozšíření `EditorPermission`:** `docs/01-architecture.md:119` a `docs/04-rbac-abac-matrix.md:45` uvádějí 6 práv a 8 modulů z `ModuleConfig`. Kód přidal práva `canMarkMandatory` a `canViewReceipts` (`prisma/schema.prisma:180-195`, `src/lib/editor-modules.ts:1-34`) a samostatné editorské moduly `pages` a `forms` (mimo 8 klíčů `MODULE_KEYS`). Export odpovědí formulářů už se neřídí `documents.canManage` (`docs/01:188`), ale `forms.canView`/`forms.canManage`/autorstvím (`src/features/forms/form-service.ts:23-37`).

### 1.2 Datový model, API a architektura (`docs/01-architecture.md`)
- **[STŘEDNÍ] Nové entity a pole z `v0.4.0`–`v0.5.0`:**
  - `Page`: přibyla hierarchie `parentId`, `sortOrder`, `isHub`, `archivedAt`, self-relace `PageHierarchy`, API `POST /api/v1/pages/reorder` a `POST /api/v1/pages/bulk` (chybí v `docs/01:179-181`).
  - Životní cyklus obsahu: `Article.archivedAt`, `Document.publishedAt`/`archivedAt`/`isQuickLink`, `FormDefinition.publishedAt`/`archivedAt` (`prisma/schema.prisma:264, 321-324, 376-377`).
  - Formuláře: `FormWorkflowStatus`, `FormDefinition.workflowConfig`, `FormSubmission.workflowStatus`/`assignedToId`/`internalNote`/`updatedAt` a 11 typů polí včetně `rating_scale` a `semantic_differential` (`src/features/forms/form-schema.ts:3-15`).
  - Merch: `MerchProduct.isActive` bylo nahrazeno za `status: MerchProductStatus` (`ACTIVE | DRAFT | ARCHIVED`) + `deletedAt`; přibylo `MerchOrder.archivedAt` (`prisma/schema.prisma:65-69, 428-429, 479`).
  - Nový model `MediaAsset` (`/api/v1/media/**`) a `Category.colorToken` (`prisma/schema.prisma:236, 566-585`).
  - `IntegrationSyncState.adapterKey` nově zapisuje i `"slack"` (`src/lib/adapters/slack/index.ts:139`); v `src/lib/api-error.ts:10` přibyl 10. chybový kód `OUT_OF_STOCK` (409).
- **[STŘEDNÍ] Architektura Next.js 16, Tailwindu a Prisma 7:**
  - `next.config.ts:5-6` používá `cacheComponents: true` a `partialPrefetching: true` (a `export const instant = false` v layoutech), `docs/01` a `docs/06` to nezmiňují.
  - `docs/01:62` uvádí `@tailwindcss/postcss`, kód používá `@tailwindcss/turbopack` (`package.json:53`, `next.config.ts:17-24`).
  - Chybí zmínka o `prisma.config.ts`, `@prisma/adapter-pg`, `src/generated/prisma`, `prisma/seed.prod.ts`, `prisma/seed-demo-content.ts`, dynamickém `src/app/manifest.ts` (místo `public/manifest.webmanifest`) a `public/sw.js` + `/offline`.
  - `docs/01:254` uvádí „Session v Redis“, reálně `src/lib/auth.ts:59-64` kombinuje `PrismaAdapter` + `strategy: "jwt"` + `sid` ověřovaný v Redis.
  - `docs/01:4, 17, 275` a `docs/06:4, 211` stále obsahují zastaralé poznámky o tom, že aplikační kód „vznikne až ve Fázi 0“.

### 1.3 IA, design systém a integrace (`docs/02`, `docs/03`, `docs/05`)
- **[STŘEDNÍ] Porušení pravidla max 2 úrovní navigace (`docs/03:3, 69`):** `pageNavChildren()` (`src/lib/navigation.ts:206-229`) a `SidebarNav.tsx:76-127` rekurzivně vykreslují 3+ úrovně (`Stránky → Pobočky → Pobočka Zlín, Za Dvorem`).
- **[NÍZKÉ] Drift menu a URL (`docs/03`):** `Správa obsahu` má navíc `Stránky`, `Formuláře`, `Povinné čtení`, `Kategorie`, `Štítky`; `/nastaveni/stitky` a `/nastaveni/opravneni` jsou redirecty; přibyly `/formulare`, `/stranky`, `/profil`, `/merch/moje-objednavky`, `/offline`.
- **[NÍZKÉ] Design systém (`docs/02:40-77`):** Chybí `--badge-danger` a `--badge-danger-foreground` (jsou v `brand/tokens.css:38-39, 74-75` a `globals.css:40-41, 114-115`).
- **[NÍZKÉ] Integrace (`docs/05`):** Giriton timeout `8000 ms` v docs vs. `5000 ms` cap v `live.ts:4, 29`; Giriton mock obsahuje i T5; Slack má 3. webhook `SLACK_WEBHOOK_FORM_SUBMISSION` a `SLACK_MANDATORY_NEWS_REVEAL_TARGETED_TITLE`; Kalendář používá režimy `mock | ICS | GOOGLE_API` + `CALENDAR_TIMEOUT_MS`/`CALENDAR_ICS_MAX_BYTES`; ADFS má navíc `ADFS_OBJECT_ID_CLAIM=oid`.

---

## 2. Bezpečnost a fail-closed hranice

Zkontrolováno všech **79 API rout** v `src/app/api/**` (76 chráněných `/api/v1/*`, `/api/v1/health`, `/api/v1/auth/dev/identities`, `/api/auth/[...nextauth]`) a všechny **4 Server Actions** (`src/features/auth/auth-actions.ts`, `src/app/(public)/prihlaseni/page.tsx`).

### 2.1 Pozitivní stav (ověřené silné stránky)
- **Fail-closed autentizace:** Všech 76 chráněných API rout volá `requireUser(req)` → `getCurrentUser(req)` ověřuje JWT + `sid` v Redis + `user.isActive === true`.
- **ABAC:** `canAccessContent` (`src/lib/permissions.ts:57-97`) a `filterReaderContent` jsou konzistentně nasazeny na článcích, dokumentech, stránkách, formulářích, merchi, médiích, vyhledávání i RAG. Cizí/skrytý obsah vrací `404`.
- **CSV exporty:** Všech 6 exportních endpointů používá společný helper `toCsv()` (`src/lib/csv.ts:1-19`) s UTF-8 BOM (`\uFEFF`), středníkem `;`, ochranou proti formula injection (`^[=+\-@\t\r]`), `formatPragueDateTime()` (`Europe/Prague`) a `Cache-Control: private, no-store`.
- **`/api/v1/media/[id]` (vzorová implementace):** Ověřuje `isPathInsidePublicDir()`, magic bytes (jen JPEG/PNG/WebP), `canReadPublishedContent`/`canPreviewContent` a posílá `Content-Security-Policy: default-src 'none'; sandbox` + `X-Content-Type-Options: nosniff` + `Cache-Control: private, no-store`.
- **Ochrana před únikem `AUTH_MODE=DEV` a secretů:** V `"use client"` komponentách není žádná `NEXT_PUBLIC_*` proměnná ani secret. `isDevAuthEnabled()` (`src/lib/auth-mode.ts:11-16`) vrací při `NODE_ENV === "production"` vždy `false`. `deploy/compose.prod.yaml:92, 102` vynucuje `AUTH_MODE: ADFS` a `RUN_DB_SEED: "false"`.

### 2.2 Bezpečnostní nálezy
1. **[VYSOKÉ] Stored XSS přes `.svg` obrázky v Merchi:** `src/features/merch/merch-uploads.ts:6-13, 53-72` povoluje `.svg` bez kontroly magic bytes (povoluje i `application/octet-stream`) a `src/app/api/v1/merch/products/[id]/image/route.ts:32-41` servíruje `image/svg+xml` inline **bez** `Content-Security-Policy: default-src 'none'; sandbox` a bez `Content-Disposition: attachment`. Zabezpečit stejným způsobem jako `/api/v1/media` (zakázat `.svg`, přidat magic bytes + CSP sandbox).
2. **[VYSOKÉ] Absence globálního CSP a security headers:** Ani `next.config.ts:1-27`, ani `src/proxy.ts:22-37` nenastavují `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` ani `HSTS`. Při zavádění CSP nutno zohlednit `THEME_BOOT_SCRIPT` (`src/app/layout.tsx:59`) a `AppearanceStyle` (`src/components/layout/AppearanceStyle.tsx:12`).
3. **[VYSOKÉ] Eskalace `forms.canView` na zápis workflow odpovědí:** `PATCH /api/v1/forms/[id]/submissions/[submissionId]` (`src/app/api/v1/forms/[id]/submissions/[submissionId]/route.ts:36-46` → `src/features/forms/form-results.ts:204-216`) kontroluje jen `canViewFormResponses()`. Read-only editor (`forms.canView`) nebo původní autor formuláře bez aktivních oprávnění může měnit `workflowStatus`, `assignedToId` a `internalNote`.
4. **[STŘEDNÍ] Obejití `ModuleConfig`:**
   - `GET /api/v1/admin/read-receipts/export` (`route.ts:8-27`) nekontroluje `requireModule("news")`.
   - `/api/v1/quick-links`, `/api/v1/quick-links/[id]` a `/api/v1/quick-links/[id]/hide` nekontrolují `requireModule("dashboard")`.
   - `POST /api/v1/media` bez `entityType` (`src/features/media/media-service.ts:155-204`) nekontroluje, zda je příslušný modul zapnutý.
5. **[STŘEDNÍ] `UPLOAD_DIR` mimo `public/` není vynucen všude:** `src/lib/uploads.ts:116-133` a `src/features/merch/merch-uploads.ts:34-51` brání path traversal, ale na rozdíl od `src/lib/media-uploads.ts:121-141` nevolají `isPathInsidePublicDir()`.
6. **[STŘEDNÍ] Chybějící `X-Content-Type-Options: nosniff` u všech 6 CSV exportů** (`admin/read-receipts/export`, `articles/export`, `documents/export`, `forms/[id]/submissions/export`, `mandatory-reads/[id]/export`, `merch/orders/export-payroll`).
7. **[STŘEDNÍ] SSRF & redakce secretů:** `src/lib/adapters/slack/index.ts:103-112` volá `fetch(webhookUrl)` bez kontroly `https://` a `redirect: "manual"`; `src/lib/adapters/giriton/live.ts:48-58` bez `redirect: "manual"`; `src/lib/adapters/ssrf.ts:176-227` má TOCTOU okno pro DNS rebinding a načítá celé `arrayBuffer()` do RAM před kontrolou `maxBytes`; `src/lib/adapters/sanitize.ts:1-10` neobsahuje `SLACK_WEBHOOK_FORM_SUBMISSION`.
8. **[STŘEDNÍ] `DEV_IDENTITIES` v klientském produkčním bundlu:** `src/components/layout/TopBar.tsx:18, 127` staticky importuje `DevIdentitySwitcher` → testovací identity `t1`–`t5` se přibalují do klientského JS (server zůstává fail-closed).
9. **[NÍZKÉ] Další hardening:** `switchDevIdentityAction` (`src/features/auth/auth-actions.ts:7-19`, jen DEV) nevaliduje relativní `redirectTo`; uploady v `documents/route.ts:57` a `merch/admin/products/[id]/image/route.ts:15` volají `file.arrayBuffer()` před kontrolou `file.size` a bez `try/catch` kolem `req.formData()`; chybí `isUuid()` před Prisma dotazem na 5 místech (`articles/[id]/read-receipt`, `document-service.ts:117`, `page-service.ts:500`, `documents/route.ts:62`, `articles/route.ts:61`); cookie `intraweb-theme` (`src/app/api/v1/me/route.ts:77-83`) nemá `secure` v prod; `src/lib/csv.ts:1` neescapuje úvodní mezeru před formulí (`" =1+1"`); `src/lib/current-user.ts:92-100` drží nevyužitou podporu `Authorization: Bearer` z Redis; `merch-admin.ts` vrací při chybě oprávnění `404` místo `403` (a `merch/admin/products/[id]/image/route.ts:30-32` mapuje neznámou chybu na `422`).

---

## 3. RAG, AI pipeline a externí integrace

### 3.1 SDK, Vertex AI a `mock` vs. `live` izolace
- **Vyhovuje:** Používá se `@google/genai` (`^3.12.0`), `vertexai: false` (`src/lib/adapters/gemini/live.ts:36-42`), explicitní zákaz `/vertex|aiplatform/i` (ř. 30–32), bez zbytků `@google/generative-ai` v kódu (zastaralý odkaz byl jen v `.cursor/skills/rag-document-pipeline/SKILL.md:30`).
- **Fail-closed live režim:** `readGeminiLiveConfig()` bez `GEMINI_API_KEY` či modelů vyhodí `GeminiConfigError` a nespadne na `mock`.
- **Izolace `mock` vs `live` embeddingů:** `src/lib/rag/store.ts:7-22` zapisuje `metadata.embeddingMode`, `embeddingModel` a `embeddingDimensions` (`768`). V `live` režimu `src/lib/rag/search.ts:255-257` filtruje `embeddingMode = 'live'` a shodu `embeddingModel`, takže se mock a live vektory v produkčním vyhledávání nemíchají. (Naopak `mock` vyhledávání na ř. 265–302 `embeddingMode` nefiltruje a nepoužívá vektory — vyhledává přes `ILIKE`.)
- **Neověřeno staticky:** Platnost výchozích ID modelů `gemini-3.8-flash` a `gemini-embedding-2` proti živému Gemini Developer API (bez API klíče a síťového dotazu nelze ověřit).

### 3.2 Nálezy v RAG & AI pipeline
1. **[VYSOKÉ] Duplicitní RAG kontext v `systemInstruction` + user message:** `src/lib/rag/chat.ts:110-117` vloží `wrapRetrievedContext()` do `system`, a `src/lib/adapters/gemini/live.ts:99-117` pošle `input.system` jako `systemInstruction` a **podruhé** přiloží `contextBlock(input)` do uživatelské zprávy. Zdvojnásobuje vstupní tokeny a oslabuje izolaci vůči prompt injection.
2. **[VYSOKÉ] `liveGeminiAdapter.embed()` bez `try/catch`, batchingu, retry a `taskType`:** `src/lib/adapters/gemini/live.ts:68-89` při chybě API propaguje surovou výjimku → `/api/v1/chat` vrací `500 INTERNAL_ERROR` místo `503 INTEGRATION_UNAVAILABLE` (`src/app/api/v1/chat/route.ts:66-70`). Sériové volání v cyklu po 1 chunku bez 1× retry a s ručním textovým prefixem místo `config.taskType` hrozí timeouty při reindexaci. `src/lib/rag/reindex.ts:34-40, 53-59` nezajišťuje sanitizaci `error.message`.
3. **[VYSOKÉ] Chybějící pgvector index + neindexovatelné řazení:** Chybí HNSW/IVFFlat index na `DocumentChunk.embedding` (`prisma/schema.prisma:404-419`). Řazení `ORDER BY CASE WHEN ${tagMatchSql(tokens)} THEN 0 ELSE 1 END, c.embedding <=> ...` v `src/lib/rag/search.ts:259-261` navíc znemožní využití ANN indexu i po jeho vytvoření.
4. **[VYSOKÉ] Extrakce příloh bez timeoutu/zip-bomb limitů a synchronní běh v HTTP requestech:** `src/lib/rag/extract.ts:88-158` má limit vstupního souboru (`MAX_UPLOAD_MB`), 400 000 znaků a 200 chunků, ale žádný timeout, limit stran PDF ani `sheetRows` u synchronního `XLSX.read`. `createDocumentFromUpload`, `updateDocument` (`src/features/documents/document-service.ts:206, 292`) a `POST /api/v1/chatbot/reindex` (`route.ts:22`) běží synchronně v HTTP requestu.
5. **[STŘEDNÍ] ABAC a pokrytí obsahu v RAG:**
   - **Pre-filter před LLM funguje:** SQL `WHERE` v `src/lib/rag/search.ts:207-226` kontroluje `ModuleConfig`, `deletedAt IS NULL`, `status = 'PUBLISHED'` a `ContentAudience` před `LIMIT`, a navíc probíhá post-check `filterRagChunks()` (i pro `ADMIN`).
   - **Nekonzistence `GroupDefinition.isActive = false`:** SQL (`search.ts:45-62`) neaktivní cílové skupiny ignoruje, zatímco `loadAudienceMap()` + `canAccessContent()` je u `targetGroups` neodfiltruje → zbytečně obsazují sloty v `LIMIT 8` a následně se zahodí.
   - **Chybějící `title`/`description`/`fileName` dokumentu:** `src/lib/rag/index-item.ts:70-83` indexuje jen extrahovaný obsah souboru + taxonomii; název a popis dokumentu v chunku chybí.
   - **Nepokryté bloky BlockNote:** `extractArticleText` (`src/lib/rag/extract.ts:33-86`) pokrývá `paragraph`, `heading` (H1–H4), seznamy, `quote`, `callout`, `table`, `codeBlock`, `image` (`caption`/`alt`), ale **zcela ignoruje povolené bloky `file`, `video`, `audio`** (text v `props.caption`/`props.name`) a stav `checked` u `checkListItem`.
   - **Chybějící reindexace při změně/přesunu kategorie:** `src/features/taxonomy/category-service.ts:111-218` nevolá `syncArticleIndexSafe`/`syncDocumentIndexSafe` (v chunkách zůstávají staré názvy kategorií).
   - **Křehké `$queryRawUnsafe`:** `src/lib/rag/search.ts:41, 126, 160-180, 238-301` ručně escapuje řetězce místo parametrizovaných dotazů (`$1..$N`) a neescapuje `%`/`_` v `ILIKE`.
   - **Chybějící `try/catch` v `/asistent` a prod fallback:** `src/app/(portal)/asistent/page.tsx:13` při neplatném `GEMINI_MODE` spadne s 500; `deploy/compose.prod.yaml:98` má `GEMINI_MODE: ${GEMINI_MODE:-mock}`.
   - **Formát `.md` u `Document`:** `ALLOWED_UPLOADS` (`src/lib/uploads.ts:5-10`) podporuje PDF/DOCX/XLSX/TXT (nikoli `.md`, které umí jen editor import); přílohy v článcích/stránkách jsou výhradně obrázky (`MediaAsset`), dokumenty se indexují přes `Document`.

### 3.3 Externí integrace (Giriton, Slack, Kalendář)
- **[VYSOKÉ] ICS kalendář:** `src/lib/adapters/calendar/ics.ts:22-113` nepodporuje `RRULE`/`EXDATE`/`RDATE`, neodfiltruje `STATUS:CANCELLED` a při neznámém `TZID` (Windows časové zóny z Exchange) `zonedLocalToUtc()` (`src/lib/prague-time.ts:69-85`) vyhodí `RangeError` a shodí celý feed.
- **[STŘEDNÍ] Nefunkční cache/fallback:**
  - Kalendář (`src/lib/adapters/calendar/index.ts:51-94`, `src/features/calendar/calendar-service.ts:11-12`): `from`/`to` mají přesnost na milisekundy z `Date.now()` a vstupují do Redis klíče per-user → **0 % cache hit rate** a mrtvý degradovaný fallback.
  - Giriton (`src/lib/adapters/giriton/index.ts:60-85`): `catch` větev čte stejný expirovaný Redis klíč místo samostatného stale klíče; `live.ts` nemá 1× retry a `attendance-service.ts:32-33` nevaliduje `year`/`month`.
  - Google Calendar (`src/lib/adapters/calendar/google.ts:4, 80-81`): celodenní události parsované v UTC místo `Europe/Prague`, bez stránkování, bez cache OAuth tokenu, hardcoded timeout `5000 ms`.
  - `/nastaveni/integrace` (`src/app/(portal)/nastaveni/integrace/page.tsx:1-16`): pouze statický `ShellPage` bez čtení `IntegrationSyncState`.

---

## 4. Databáze, migrace a seed

### 4.1 `prisma/schema.prisma` vs. `prisma/migrations/` (12 migrací)
- **[VYSOKÉ] Drift 3 indexů:** Migrace `20261229190000_merch_lifecycle/migration.sql:21-22` (`MerchOrder_archivedAt_idx`, `MerchOrder_status_archivedAt_idx`) a `20261228140000_phase5_merch_variants/migration.sql:76` (`MerchOrderItem_variantId_idx`) vytvořily 3 indexy, které **chybí** v `prisma/schema.prisma:468-500`. Příští `prisma migrate dev` by je odstranil.
- **[STŘEDNÍ] `FormSubmission.updatedAt` default:** Migrace `20261229180000_form_workflow/migration.sql:11` nastavuje `DEFAULT CURRENT_TIMESTAMP`, zatímco `schema.prisma:394` používá `@updatedAt` (bez defaultu).
- **[NÍZKÉ] Ruční SQL objekty mimo Prisma PSL:** Částečné unikátní indexy (`DashboardLayout_*_uidx`, `DocumentChunk_*_uidx`), výrazový unikátní index (`MerchProductVariant_product_size_color_key`) a 8 `CHECK` constraintů existují jen v SQL migracích — při generování budoucích migrací nutno hlídat `migration.sql`.
- **Neověřeno staticky:** Spuštění `prisma migrate status` / `prisma migrate diff` proti živé PostgreSQL databázi.

### 4.2 Relace, `onDelete` a indexy
- **[VYSOKÉ]** Chybí pgvector index na `DocumentChunk.embedding` (`prisma/schema.prisma:411`).
- **[STŘEDNÍ] Chybějící výkonnostní indexy:**
  - `Article`: chybí `@@index([status, deletedAt, publishedAt])`, `@@index([isMandatory, status, deletedAt])`, `@@index([categoryId])`, `@@index([authorId])`.
  - `Document`: **žádný index kromě PK** — chybí `@@index([status, deletedAt])`, `@@index([categoryId])`, `@@index([uploadedById])`.
  - `Page` a `FormDefinition`: chybí `@@index([status, deletedAt])`, `@@index([authorId])`.
  - `ReadReceipt`: chybí `@@index([articleId, articleVersion])` (horké pro reporty a `CASCADE`).
  - `MerchCreditLedger`: **žádný index kromě PK** — chybí `@@index([userId, createdAt])`, `@@index([orderId])`.
  - `MerchOrder` a `MerchOrderItem`: chybí `@@index([userId, createdAt])`, `@@index([orderId])`, `@@index([productId])` (+ zapsat 3 existující indexy z migrací).
  - Další FK: `UserGroup(groupId)`, `ArticleTag(tagId)`, `DocumentTag(tagId)`, `ContentAudience(groupId)`, `AuditLog(actorId)`, `AuditLog(entityType, entityId)`, `User(isActive, lastName, firstName)`.
- **[STŘEDNÍ] `onDelete: Cascade` na auditně/finančně citlivých tabulkách:** `MerchOrder.user` (`schema.prisma:482`), `MerchCreditLedger.user` (`462`), `ReadReceipt.user` (`304`) a `FormSubmission.user` (`396`) mají `Cascade` místo `Restrict` — případné tvrdé smazání `User` by zničilo mzdové souhlasy, kreditový ledger a potvrzení povinného čtení. Polymorfní `ContentAudience.entityId` a `MediaAsset.entityId` nemají DB FK (riziko osiřelých řádků při přímém mazání).
- **[NÍZKÉ] Redundantní indexy:** `ContentAudience_entityType_entityId_idx` (`schema.prisma:293`, levý prefix `@@unique`), `MerchProductVariant_productId_idx` (`451`, zastíněný výrazovým unikátem), částečně `DocumentChunk_documentId_idx`/`articleId_idx` (`417-418`).

### 4.3 `prisma/seed.ts` vs. `prisma/seed.prod.ts`
- **Ověření `GroupDefinition` v `prisma/seed.prod.ts` (100% shoda s `docs/04-rbac-abac-matrix.md:53-72`):**
  - `seed.prod.ts:48-49` volá `upsertGroupCatalog()` a `remapLegacyGroups()` nad `src/lib/group-catalog.ts:9-35`:
  - **3 divize (`division`):** `EPA`, `DID`, `GS` („G&S“).
  - **9 lokací (`location`):** `ZLIN_ZA_DVOREM`, `ZLIN_ZAMECKA`, `ZLIN_TIC`, `PRAHA_FLOW`, `BRNO_FIMU`, `OSTRAVA_SKELET`, `OLOMOUC`, `PREROV`, `VSETIN`.
  - **3 role/pozice (`position`):** `TOP_MANAGEMENT`, `TEAM_LEADER`, `EMPLOYEE`.
  - Plus 3 remap pravidla (`ZLIN → ZLIN_ZA_DVOREM`, `OSTRAVA → OSTRAVA_SKELET`, `BRNO → BRNO_FIMU`).
- **[KRITICKÉ] Bootstrap deadlock v `seed.prod.ts` + ADFS:** `seed.prod.ts:118` a `deploy/DEPLOYMENT_RHEL_PODMAN.md:77` nezakládají žádného uživatele a předpokládají, že se první `ADMIN` nejprve přihlásí přes ADFS. `completeAdfsLogin()` (`src/lib/adapters/adfs/index.ts:222-229`) ale uživatele nenalezeného v tabulce `User` odmítne. Na čisté DB se bez ručního vložení účtu nikdo nepřihlásí.
- **[VYSOKÉ] Respekt k `deletedAt` v `prisma/seed.ts` a `seed-demo-content.ts`:** Ochrana `deletedAt` existuje **jen u `Page`** (`seed.ts:582-584, 624-627`, `seed-demo-content.ts:687-690, 861-864, 902`, a i u `provozni-rad` na ř. 608 se přesto smaže `ContentAudience`). U `Article`, `Document`, `FormDefinition`, `MerchProduct` a `MediaAsset` re-seed bez kontroly nastaví `deletedAt: null` a vytáhne záznamy z koše (a `seed.ts:741` smaže všechny `FormSubmission` demo formuláře).
- **[STŘEDNÍ] Dev guard v `seed.ts:16-29`:** Blokuje `AUTH_MODE=ADFS` a `NODE_ENV=production` bez `AUTH_MODE=DEV`, ale povoluje `NODE_ENV=production` + `AUTH_MODE=DEV` (přestože `isDevAuthEnabled()` při `NODE_ENV=production` vrací `false`).
- **[STŘEDNÍ] Destruktivní opakovaný běh `seed.prod.ts:51-105`:** Při opakovaném spuštění přepíše adminem upravené `SiteSettings` (`siteName`, `logoPath`, `faviconPath`), globální `DashboardLayout.widgets` a znovu aktivuje deaktivované `Category`; navíc neinicializuje výchozí `ModuleConfig.settings` (`mandatoryReminderMinutes`, `creditToCzkRate`), na rozdíl od `seed.ts:773-842`.

---

## 5. Technický dluh a kvalita kódu

### 5.1 Automatický sken markerů (mimo gitignored `src/generated/`)
| Marker | Počet výskytů | Stav / Poznámka |
|---|---|---|
| `// TODO` / `TODO:` | **0** | Čisté |
| `// FIXME` / `FIXME:` | **0** | Čisté |
| `@ts-ignore` / `@ts-expect-error` | **0** | Čisté |
| `: any` / `as any` / `<any>` | **0** | Čisté (strict TypeScript dodržen) |
| `dynamic = "force-dynamic"` | **0** | Čisté (připraveno pro Next.js 16 Cache Components) |
| `dangerouslySetInnerHTML` | **2** | `src/app/layout.tsx:59` (statická konstanta `THEME_BOOT_SCRIPT`); `src/components/layout/AppearanceStyle.tsx:12` (hex tokeny validované `isHexColor` v `parseAppearance()`, ale `appearanceStyle()` samotné re-validaci nemá) |

### 5.2 Největší soubory v `src/` (mimo `src/generated/`)
1. `src/features/merch/MerchAdmin.tsx` — **1 061 řádků** (kandidát na rozdělení: katalog/varianty, objednávky, kredity)
2. `src/features/editor/EditorToolbar.tsx` — **909 řádků** (kandidát na rozdělení dle skupin nástrojů)
3. `src/app/globals.css` — **679 řádků**
4. `src/features/admin/ManageBulkBoard.tsx` — **563 řádků**
5. `src/features/merch/merch-admin.ts` — **517 řádků**
6. `src/features/merch/merch-orders.ts` — **501 řádků**
7. `src/features/pages/page-service.ts` — **500 řádků**
8. `src/features/merch/MerchShop.tsx` — **468 řádků**

### 5.3 Duplicitní helpery a drobné architektonické nekonzistence
- **`extensionOf()`** je duplikována 3× identicky: `src/lib/uploads.ts:28`, `src/lib/media-uploads.ts:31`, `src/features/merch/merch-uploads.ts:17`.
- **Upload logika obrázků rozdělena na 2 nekonzistentní větve:** `src/lib/media-uploads.ts` (přísná — jen JPEG/PNG/WebP, magic bytes, `isPathInsidePublicDir`) vs. `src/features/merch/merch-uploads.ts` (slabší — povoluje SVG, bez magic bytes, bez `isPathInsidePublicDir`).
- **Tenké re-export wrappery:** `src/features/taxonomy/AudiencePicker.tsx` (1 řádek re-exportující `AudienceMatrixPicker`) a `src/features/taxonomy/TagInput.tsx` (1 řádek re-exportující `TagPicker`).
- **`cn` helper:** `src/lib/utils.ts:1` re-exportuje `cn` z npm balíčku `cn`, ale `src/components/ui/*.tsx` importují přímo z `"cn"`; `package.json:33` má navíc nepoužitý balíček `next-themes`.
- **Dvojí volání `completeAdfsLogin()` při přihlášení:** `src/lib/auth.ts:75` (`callbacks.signIn`) i `src/lib/auth.ts:85` (`callbacks.jwt`) volají kompletní `completeAdfsLogin()` — při každém ADFS přihlášení proběhne `user.update` + `syncGroups` + `recordIntegrationSuccess` 2×.

### 5.4 Přesná příčina varování `vitest.config.ts`
Ověřeno přímým spuštěním `npx vitest list` a `npx vitest run tests/api-error.test.ts` (Vitest `5.1.2` / Vite `8.4.6`):
```text
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
```
- **Příčina:** `package.json` neobsahuje `"type": "module"`, takže Node/Vite nakládá s `vitest.config.ts` jako s CommonJS, ale soubor na ř. 1–4 používá ESM `import`/`export default`.
- **Skrytá past při budoucí opravě:** `vitest.config.ts:12` používá CJS globální proměnnou `__dirname` (`path.resolve(__dirname, "./src")`). Pouhé přejmenování na `vitest.config.mts` bez náhrady `__dirname` za `import.meta.dirname` (Node ≥ 22) nebo `fileURLToPath(new URL("./src", import.meta.url))` by vyhodilo `ReferenceError`.

---

## 6. UI/UX & Brand hygiena

### 6.1 Barvy, tokeny a Base UI (`@base-ui/react`)
- **Hardcoded hex barvy mimo `globals.css`/`tokens.css`:** V žádném `.tsx` souboru **0 výskytů**. Jediné hex hodnoty v `src/` jsou výchozí tokeny v `src/lib/appearance-tokens.ts:14-19` (`#1b365d`, `#2f5280`, `#0f5c6b`, `#ffffff`) a `src/app/manifest.ts:13-14` (`#ffffff`, `#1b365d`).
- **Migrace na `@base-ui/react` (`components.json` `"style": "base-nova"`):** **0 výskytů `asChild`** a **0 importů `@radix-ui/*`** v celém `src/`.
- **[NÍZKÉ]** Mrtvý Radix selektor `data-[state=delayed-open]:*` zůstal v `src/components/ui/tooltip.tsx:52` (Base UI používá `data-open` / `data-closed`).
- **[STŘEDNÍ] Chyby tmavého motivu:**
  - `src/features/admin/AppearanceForm.tsx:96-104, 142, 225`: vykresluje přímo černé `logoPath` (v dark módu neviditelné místo `ThemeLogo`) a inline `previewStyle` kombinuje světlé `--brand-primary` (`#1b365d`) s tmavým `--brand-primary-foreground` (`#0c1420`) → porušení WCAG AA.
  - `src/features/editor/BlockNoteEditor.tsx:70` a `src/components/ui/sonner.tsx:9` mají natvrdo `theme="light"`.

### 6.2 Anglické texty a surové kódy v českém UI
- **[VYSOKÉ] BlockNote editor bez českého slovníku (`src/features/editor/BlockNoteEditor.tsx:52-77`):** Nepředává `dictionary` (`@blocknote/core` 0.59.0 nemá vestavěnou češtinu) → slash menu, placeholdery a menu bloků/tabulek jsou anglicky.
- **[STŘEDNÍ] Surové role `USER`/`EDITOR`/`ADMIN` v UI:** `src/components/layout/TopBar.tsx:120`, `src/app/(portal)/profil/page.tsx:33`, `src/features/admin/UsersAdmin.tsx:93, 188-190` (a DEV login `src/app/(public)/prihlaseni/page.tsx:51`).
- **[STŘEDNÍ] Surové kódy skupin, zdrojů a auditu:** `src/app/(portal)/profil/page.tsx:17, 37` zobrazuje `division: DID, location: ZLIN_ZA_DVOREM`; `src/app/(portal)/nastaveni/audit/page.tsx:34-36` vypisuje UTC `toISOString()` a anglické kódy `log.action`/`log.entityType`; `src/features/admin/UsersAdmin.tsx:231, 268` vypisuje `LOCAL`.
- **[NÍZKÉ]** Technické anglicismy v tooltipech `src/features/editor/EditorToolbar.tsx:673, 690, 699` (`blockquote`, `callout`) a prázdný placeholder `/nastaveni/integrace`. Shadcn dialogy/sheety/command a `src/lib/api-error.ts` jsou přeložené čistě česky.

### 6.3 Složka `brand/` a PWA ikony
- **Stav `brand/` (10 souborů, 7,07 MB):** `logo_monet_black.png`, `logo_monet_white.png` (1:1 zkopírovány do `public/icons/`), `tokens.css` (1:1 s `globals.css`, stále dočasné korporátní barvy bez finálního logomanuálu), `README.md` (zastaralý údaj „57 fotografií“ na ř. 8 — reálně jich je **6**) a 6 velkých `.jpg` fotografií (používají se v `prisma/seed-demo-content.ts:418-460`).
- **[VYSOKÉ] Destruktivní `scripts/generate-pwa-icons.mjs:31-84`:** Kreslí 4 geometrické proužky a při spuštění zničí reálné brandové ikony `MONET +` (`public/icons/icon-192.png` a `icon-512.png`).
- **[STŘEDNÍ] PWA / ikony:** `apple-touch-icon` v `src/app/layout.tsx:34` používá `icon-192.png` s průhlednými rohy (na iOS černé rohy); `src/app/manifest.ts:14-35` má u 512px pouze `purpose: "maskable"` (chybí `"any"`) a natvrdo `theme_color`/`description` mimo `SiteSettings`; `src/app/favicon.ico` (15 086 B, velikost odpovídá výchozímu Next.js faviconu) koliduje s `metadata.icons` (`/icons/icon.svg`); `public/icons/icon.svg` má monogram `M+`, zatímco PNG ikony mají wordmark `MONET +`.
- **[NÍZKÉ]** `public/sw.js:32-38` má redundantní regexy pod `/api/` a `public/icons/.gitkeep` je zbytečný.

---

## 7. Windows → RHEL rootless Podman připravenost

### 7.1 Konce řádků (LF vs. CRLF) a case-sensitivity importů
- **LF kontrola:** Byte-level kontrola všech **509 git-sledovaných textových souborů** nalezla **0 souborů s CRLF**. `.editorconfig` a `.gitattributes` správně vynucují LF.
- **[STŘEDNÍ] Bug v `scripts/check-lf.sh:29-40`:**
  - Soubory `deploy/*.yaml`, `deploy/*.yml`, `deploy/*.md` kontroluje dvakrát.
  - Smyčka `find ... | while IFS= read -r file; do check_file ...; done` běží v POSIX `/bin/sh` v subshellu — proměnná `status=1` nastavená uvnitř `while` se po skončení roury ztratí a skript vrátí exit code `0` i při nálezu CRLF! Navíc nekontroluje `src/`, `prisma/` ani `.env.example`.
- **Case-sensitivity importů:** Automatická kontrola všech relativních (`./`, `../`) a `@/` importů v `src/`, `prisma/`, `scripts/`, `tests/` nalezla **0 nesouladů velikosti písmen** a **0 nerozpoznaných lokálních importů**. `tsconfig.json:9` má `forceConsistentCasingInFileNames: true`.

### 7.2 `Dockerfile`, `compose.yaml`, `deploy/compose.prod.yaml`
- **Non-root UID 1001, `:Z`, healthchecky:** `Dockerfile` (stage `runner` i `migrator`) správně vytváří `intraweb` s `APP_UID=1001`/`APP_GID=1001` (vyhýbá se `node` UID 1000) a běží jako `USER intraweb:intraweb`. Bind mounty v `compose.yaml` i `deploy/compose.prod.yaml` používají `:Z` a pro `init.sql` `:ro,Z`. Healthchecky existují pro `db` (`pg_isready`), `redis` (`redis-cli ping`) i `app` (`/api/v1/health`).
- **[KRITICKÉ] Chybějící soubory v `Dockerfile` (`runner` a `migrator`):**
  - `runner` (`Dockerfile:40-56`) kopíruje `scripts/reindex-rag.ts`, ale nekopíruje `src/lib/rag/**` ani další `src/lib/*` moduly, které `reindex-rag.ts` importuje → příkaz v `deploy/DEPLOYMENT_RHEL_PODMAN.md:77` selže.
  - `migrator` (`Dockerfile:82-90`) i `runner` kopírují `prisma/`, ale nekopírují `src/lib/group-remap.ts`, `src/lib/group-catalog.ts` (importované ze `seed.prod.ts:5` i `seed.ts:9`) ani závislosti `seed-demo-content.ts` → příkaz `npx tsx prisma/seed.prod.ts` v `migrator` (`DEPLOYMENT_RHEL_PODMAN.md:72`) i `prisma db seed` v `docker-entrypoint.sh:33` v kontejneru selžou.
- **[VYSOKÉ] Chybějící FQDN názvy imagů (`docker.io/...`):**
  - `Dockerfile:6, 11, 19, 73`: `FROM node:${NODE_VERSION}` místo `docker.io/library/node:${NODE_VERSION}`.
  - `compose.yaml:10, 29` a `deploy/compose.prod.yaml:10, 32`: `pgvector/pgvector:pg16` a `redis:7-alpine` místo `docker.io/pgvector/pgvector:pg16` a `docker.io/library/redis:7-alpine`. Na RHEL Podman s `short-name-mode="enforcing"` neinteraktivní pull/build selže.
- **[STŘEDNÍ] `sessionCookieName()` vs. `compose.yaml` (`NODE_ENV=production` nad HTTP):** `src/lib/current-user.ts:13-19` vyžaduje `__Secure-authjs.session-token` při `NODE_ENV === "production"`, zatímco NextAuth v5 nad HTTP (`http://localhost:3000` v `compose.yaml`) vydává `authjs.session-token` bez `__Secure-`. Lokální `compose.yaml` navíc kombinuje `NODE_ENV=production` s `RUN_DB_SEED: ${RUN_DB_SEED:-true}`, ačkoliv `isDevAuthEnabled()` při `NODE_ENV=production` DEV přihlášení vypne.
- **Neověřeno staticky:** Skutečný `podman build` / `podman compose up`, SELinux kontexty, `/etc/subuid` mapování a `podman unshare chown 1001:1001` na cílovém RHEL 8/9 serveru.

### 7.3 Porovnání klíčů `.env.example` vs. `process.env.*` v kódu
*(Hodnoty z `.env` nebyly čteny ani vypisovány; porovnány pouze názvy klíčů.)*
- Celkem nalezeno **44** unikátních `process.env.*` klíčů v `src/`, `prisma/`, `scripts/`, `next.config.ts`, `prisma.config.ts`.
- **[STŘEDNÍ] Používáno v kódu, ale CHYBÍ v `.env.example`:**
  - `MAX_MEDIA_UPLOAD_MB` (`src/lib/media-uploads.ts:24`) — chybí dokumentace a výchozí hodnota (`10`) v `.env.example`.
- **[NÍZKÉ] Definováno v `.env.example`, ale nepoužívá se přímo v kódu ani v `compose*.yaml`:**
  - `ADFS_REDIRECT_URI` (NextAuth v5 si callback URI skládá sám z `AUTH_URL`; v `.env.example:23` a `DEPLOYMENT_RHEL_PODMAN.md:122` může mást operátora, že ovlivňuje aplikaci).
  - `APP_PORT` (`.env.example:7` — `compose` používá `APP_PUBLISH_PORT` a `PORT`).
  - `POSTGRES_HOST` (`.env.example:43` — nepoužito v kódu ani compose).
  - `HOSTNAME` (`.env.example:9` — čte jej interně Next.js standalone `server.js`, v `Dockerfile:28` a `compose*.yaml` je nastaven explicitně na `0.0.0.0`).

---

## 8. Testy a pokrytí (21 testovacích souborů)

V `tests/` je **21 testovacích souborů** (`*.test.ts`) + `tests/rag-fixtures.ts`:
- **6 čistých unit testů bez DB** (`api-error`, `navigation`, `permissions`, `phase3`, `ssrf-dns`, `editor-media-rag`).
- **15 integračních testů proti reálné PostgreSQL DB** (a `phase6.test.ts` také proti Redis) spoléhajících na seedované identity `T1`–`T5`.
- **Neověřeno staticky:** Kompletní běh `npm test` proti DB (spuštěn pouze čistý bezdatabázový unit test `tests/api-error.test.ts` kvůli zachycení varování `vitest.config.ts`, bez zápisu do DB).

### Co je dobře pokryté
- ABAC matice `canAccessContent` (C0–C8 × T1–T5), normalizace štítků a limit 5, CSV formula escaping + BOM + `Europe/Prague`, sanitizace BlockNote obsahu a importu MD/DOCX, SSRF IPv4/IPv6/DNS blokace, základní merch pricing/checkout/refund, anonymita a workflow formulářů, základní koš/obnova článků/dokumentů, lifecycle datumy a 2-uzlový cyklus hierarchie stránek.

### Kde chybí klíčové testy
1. **[KRITICKÉ] 55 ze 79 API rout bez přímého HTTP testu** (pouze 24/79 je importováno v `tests/`) — chybí zejména merch objednávky/kredity/export-payroll/obrázky, CRUD & bulk pro články/dokumenty/stránky/formuláře/kategorie, admin nastavení, `chatbot/reindex`, `editor/import`, `attendance`, `calendar`, `dashboard`, `search`, `people`, `me`, `notifications`, `quick-links`, `health`.
2. **[KRITICKÉ] Souběžnost (race conditions) v merchi:** žádný test paralelního `placeMerchOrder` na `stock = 1` nebo sdílený kreditový zůstatek (`FOR UPDATE` ověřeno jen staticky), ani souběžné storno/refund či `credits/adjust`.
3. **[VYSOKÉ] E2E HTTP testy médií a souborů:** `/api/v1/media` a `/api/v1/media/[id]` mají jen test na `401` (chybí reálný upload + ABAC download 200/404 + hlavičky); `GET /api/v1/merch/products/[id]/image` nemá žádný test; `documents/[id]/download` nemá test na `401`, chybějící soubor na disku ani path traversal v DB.
4. **[VYSOKÉ] Auth, Redis session, `src/proxy.ts` a Server Actions:** žádný test na `src/lib/auth.ts`, `current-user.ts` (expirace/invalidace Redis session, neaktivní user), `src/proxy.ts`, `auth-actions.ts`, ani ADFS hraniční případy (zachování `LOCAL` skupin při syncu, neplatný JSON v `ADFS_GROUP_MAP_JSON`, neaktivní uživatel).
5. **[VYSOKÉ] RAG mezery:** chybí testy pro `rate-limit.ts` (HTTP 429), `gemini/live.ts` (timeout, špatná dimenze, chybový status), `POST /api/v1/chat` ověřující citace pro T1 vs T3, `POST /api/v1/chatbot/reindex`.
6. **[STŘEDNÍ] Další hraniční případy:** 3+ uzlový cyklus hierarchie stránek a mazání rodiče s dětmi; koš/obnova/purge pro `PAGE`, `FORM` a `MERCH_PRODUCT`; formula injection v CSV exportu formulářů; 0 UI komponentových a 0 E2E (Playwright) testů.
7. **[VYSOKÉ] Izolace testovací DB:** `vitest.config.ts:8` má `fileParallelism: false` a testy přímo modifikují sdílenou DB (`ModuleConfig`, jména uživatelů, `adObjectId`, `MerchOrder` záznamy se nemažou). Doporučena dedikovaná test DB nebo transakční rollback.

---

## 9. Git, `.gitignore` a hygiena prostředí

### 9.1 Git a `.gitignore`
- **Celkem sledovaných souborů:** 509.
- **Podezřelé sledované soubory:** **Žádné** (`.env`, `data/`, `.next/`, `src/generated/`, `*.tsbuildinfo` nejsou v Gitu; z `uploads/` je sledováno korektně jen `uploads/.gitkeep`).
- `.gitignore` korektně ignoruje `.env*` (mimo `.env.example`), `uploads/*` (mimo `.gitkeep`), `data/`, `.next/`, `src/generated/`, `*.tsbuildinfo` a `.vscode/*` (mimo `settings.json` a `extensions.json`).

### 9.2 Velikosti klíčových složek (lokální pracovní kopie)
| Složka | Souborů | Velikost | Poznámka |
|---|---:|---:|---|
| `.next/` | 10 389 | **2 464,34 MB** | Lokální Turbopack/Next.js dev cache (gitignored) — bezpečně mazatelná při úklidu disku |
| `node_modules/` | 56 966 | **1 113,41 MB** | Závislosti |
| `data/` | 1 494 | **67,46 MB** | Lokální PostgreSQL + Redis data (gitignored) |
| `.git/` | 1 502 | **10,88 MB** | Repozitář (velká část připadá na 6 nekomprimovaných JPG v `brand/`) |
| `uploads/` | 37 | **7,66 MB** | Lokální uploady + staré demo artefakty (gitignored) |
| `brand/` | 10 | **7,07 MB** | 6 sledovaných JPG (237 KB – 2,44 MB) + loga + `tokens.css` |
| `src/` | 445 | **4,09 MB** | Zdrojový kód aplikace (včetně `src/generated/`) |
| `tests/` | 22 | **0,20 MB** | Testy a fixtures |
| `prisma/` | 19 | **0,12 MB** | Schéma, 12 migrací, 3 seed skripty |

### 9.3 Doporučení úklidu lokálních demo dat a prostředí
1. **`uploads/` (lokálně, mimo Git):** Obsahuje směs starých ne-UUID demo souborů (`demo-logomanual.txt`, `demo-pracovni-napln-tl.txt`, `demo-predpis-prace-na-dalku.txt`, `demo-prehled-benefitu.txt`, `demo-provozni-rad-za-dvorem.txt`, `demo-vyrocni-zprava-2025.txt`), starých SVG merch obrázků (`aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1..3.svg`), zbytkových testovacích uploadů (duplicitní 280 KB PDF a 8 KB PNG) a seedovaných UUID souborů (`11111111-*`, `22222222-*`, `33333333-*`). Po finálním rozhodnutí o merch SVG a čistém re-seedu je vhodné promazat osiřelé soubory v `uploads/` mimo `uploads/.gitkeep`.
2. **`.next/` (2,46 GB):** Při přechodu na VS Code je bezpečné lokálně smazat `.next/` a provést čistý build (uvolní ~2,4 GB).
3. **`brand/*.jpg` (7 MB v Gitu):** Do produkce (při nahrazení demo dat reálným obsahem) zvážit zmenšení/optimalizaci ilustračních fotografií nebo přesun mimo Git, pokud se v produkčním `seed.prod.ts` nepoužívají.
4. **`.cursor/` a `.cursorrules`:** Ponechány nedotčené jako záloha po přechodu do `.agentrules/` a `AGENTS.md`; po ověření plné funkčnosti v Antigravity je lze v budoucnu odstranit v samostatném úklidovém commitu.

---

## Shrnutí položek „Neověřeno staticky“

Následující položky nebylo možné v rámci read-only diagnostiky ověřit bez běžící databáze, live API klíčů nebo cílového RHEL serveru:
- Průchodnost všech 15 DB/Redis integračních testů (`npm test`), `prisma migrate status` a čistý běh `prisma migrate deploy` + `seed.prod.ts` proti prázdné PostgreSQL 16/pgvector databázi.
- Funkčnost a dostupnost modelů `gemini-3.8-flash` a `gemini-embedding-2` (768D) na živém Gemini Developer API.
- Skutečný běh `podman compose -f deploy/compose.prod.yaml up --build`, SELinux enforcing (`:Z`/`:ro,Z`) a mapování `/etc/subuid` (UID 1001) na cílovém RHEL 8/9 serveru.
- Živá konfigurace ADFS (OIDC discovery, `oid` a `groups` claimy), Giriton live endpointy, Google Calendar / ICS feed a Slack webhooky ve firemní síti.
