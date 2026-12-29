# 01 — Architektura

Závazný popis struktury aplikace, modulů, datového modelu a REST kontraktu.
Implementace začíná až po dokončení základny v `docs/06-build-plan.md` (Fáze 0).

## 1. Účel a běhové prostředí

- Firemní intraweb pro cca 330 zaměstnanců, české UI.
- Kanály: responzivní web, PWA, čisté REST API pro budoucí mobilní aplikaci přes VPN.
- Vývoj: Windows. Produkce: Red Hat Linux, rootless Podman.
- Rootless Podman mapuje UID jinak než rootful Docker: u bind mountů musí být `APP_UID`/`APP_GID` a práva adresáře sladěná s uživatelem v kontejneru (výchozí `1001`, protože `1000` v `node:22-bookworm-slim` patří uživateli `node`). Pojmenované volume Podman spravuje sám; bind mount (`./uploads`, `POSTGRES_DATA_DIR`) vyžaduje zapisovatelnost pro namapované UID a na SELinux příznak `:Z`.
- Stack: Next.js (App Router, TypeScript `strict`), Tailwind CSS, shadcn/ui, Lucide Icons, PostgreSQL 16 + pgvector, Prisma, Redis, NextAuth v5, BlockNote, Gemini Developer API (`@google/genai`, `vertexai: false`). Vertex AI se nepoužívá.

## 2. Modulární struktura složek

Cílová struktura (vzniká od Fáze 0, v této základně se aplikační kód negeneruje):

```
intraweb/
  brand/                      # logo, screenshot, manuál, tokens.css
  docs/                       # 01–06, zdroj pravdy
  prisma/
    schema.prisma
    migrations/
    seed.ts
  public/
    icons/                    # PWA ikony, logo, favicon — žádné uživatelské přílohy
    manifest.webmanifest
  uploads/                    # lokální UPLOAD_DIR mimo public/; v Podmanu volume s :Z
  scripts/                    # LF, spustitelné na RHEL
  deploy/                     # Podman, systemd user units, env šablony
  src/
    app/
      (public)/               # přihlášení, chybové stránky
      (portal)/               # autentizovaný layout intrawebu
      api/                    # REST API (web + mobil)
      globals.css
      layout.tsx
    components/
      ui/                     # shadcn/ui
      layout/                 # horní lišta, menu, spodní lišta
      shared/                 # prázdné/loading/error stavy
    features/
      dashboard/
      news/
      documents/
      pages/
      forms/
      people/
      attendance/
      calendar/
      merch/
      chatbot/
      search/
      notifications/
      admin/
      auth/
    lib/
      auth.ts
      current-user.ts         # getCurrentUser(req) — session cookie, později Bearer
      db.ts
      redis.ts
      permissions.ts
      modules.ts
      api-error.ts
      audit.ts
      adapters/
        adfs/
        giriton/
        slack/
        calendar/
        gemini/
      rag/
    types/
  Dockerfile
  compose.yaml
  .env.example
```

Pravidla:

- Feature kód patří do `src/features/<modul>/`. Sdílená infrastruktura do `src/lib/`.
- Route handlery v `src/app/api/` jsou tenké: validace, volání feature/lib, jednotná chyba.
- Vypnutý modul (`ModuleConfig.enabled = false`) zmizí z menu, vyhledávání i API (HTTP 404, ne 403 — modul pro klienta neexistuje).
- Žádné `// TODO`, placeholdery ani nedokončené větve v mergovatelném kódu.
- Nahrané přílohy PDF/DOCX/XLSX/TXT se ukládají výhradně mimo `public/`, do konfigurovatelného `UPLOAD_DIR`. V Podmanu je tento adresář volume s `:Z`. Soubor se servíruje jen přes autorizovaný `GET /api/v1/documents/[id]/download` po kontrole session, modulu a `canAccessContent`. Přímá URL do `public/` ani filesystem path v odpovědi nejsou povolené.
- Tailwind ve Fázi 0 musí odpovídat skutečně nainstalované verzi. Pro Tailwind v4 se nevynucuje `tailwind.config.*`; konfigurace patří do CSS/`@tailwindcss/postcss` podle oficiálního postupu dané verze.

## 3. Case-sensitivity importů (Windows → Linux)

Windows souborový systém ve výchozím stavu nerozlišuje velikost písmen. RHEL a kontejner ano.

Povinné:

- Import musí přesně odpovídat názvu souboru na disku: `@/features/news/NewsList` ≠ `@/features/news/newslist`.
- Složky a soubory v `src/` používají konzistentní konvenci:
  - komponenty: `PascalCase.tsx` (`TopBar.tsx`)
  - ostatní TS: `kebab-case.ts` (`api-error.ts`, `can-access-content.ts`)
  - feature složky: `kebab-case` (`src/features/news/`)
- Zákaz dvou souborů lišících se jen velikostí písmen.
- Cesty v importech vždy s `/`, nikdy `\`.
- Před commitem na Windows ověřit, že Git index neobsahuje kolize typu `Foo.ts` + `foo.ts`.

## 4. Moduly (`ModuleConfig`)

Moduly se zapínají z databáze, ne z env (env jen bootstrap a tajemství).

| `moduleKey` | UI název | Poznámka |
|---|---|---|
| `dashboard` | Domů / Dashboard | vždy doporučen zapnutý |
| `news` | Aktuality / Blog | povinné čtení, Slack |
| `documents` | Dokumenty / Formuláře | RAG přílohy |
| `people` | Lidé / Organizace | |
| `attendance` | Docházka | Giriton REST |
| `calendar` | Kalendář | Google Calendar / ICS |
| `merch` | Merch e-shop | kredity + srážka ze mzdy |
| `chatbot` | AI Chatbot | RAG, stejný ABAC filtr |

`ModuleConfig`: `moduleKey` (unikátní), `enabled`, `sortOrder`, `settings` (JSON), `updatedAt`, `updatedById`.

Seed při prvním startu založí všechny klíče jako `enabled = true`, kromě případů, kdy Fáze 0 určí jinak v `.env.example` (`MODULE_*` jen pro první seed).

## 5. Koncept databázového schématu

PostgreSQL 16, rozšíření `vector`. Časy v UTC, zobrazení v `Europe/Prague`. Primární klíče UUID. Měkké mazání u obsahu (`deletedAt`).

### 5.1 Identita a oprávnění

**User**
`id`, `email` (unikátní), `name`, `lastName` (nullable), `firstName` (nullable), `team` (nullable), `jobTitle` (nullable), `phone` (nullable), `managerId` (nullable, self-relace `manager` / `subordinates`, `onDelete: SetNull`), `image` (nullable, portrét; fallback iniciály), `role` (`ADMIN` \| `EDITOR` \| `USER`), `isActive`, `themePreference` (`light` \| `dark` \| `default`), `inAppNotificationsEnabled` (výchozí `true`), `adObjectId` (nullable), `lastLoginAt`, `createdAt`, `updatedAt`.
Zobrazené jméno v adresáři je `Příjmení a jméno` z `lastName` + `firstName`, jinak `name`. Uživatel nemůže být sám sobě nadřízeným. Posledního aktivního `ADMIN` nelze deaktivovat ani snížit roli.
`ModuleConfig.settings.directoryView` u modulu `people` je `table` \| `cards` (výchozí zobrazení `/lide`; uživatel si pohled přepne v URL `zobrazeni` nebo `localStorage`).

**Account / Session / VerificationToken**
Standard NextAuth v5 (Prisma adapter).

**GroupDefinition**
`id`, `category` (`position` \| `division` \| `location`), `code` (např. `TEAM_LEADER`, `DID`, `ZLIN_ZA_DVOREM`), `name`, `source` (`AD` \| `LOCAL`), `externalId` (nullable), `isActive`.
Unikát: `(category, code)`.

**UserGroup**
`userId`, `groupId`, `assignedAt`, `assignedById`.
Unikát: `(userId, groupId)`.

**EditorPermission**
`userId`, `moduleKey`, `canView`, `canCreate`, `canEdit`, `canPublish`, `canDelete`, `canManage`.
Unikát: `(userId, moduleKey)`. Platí jen pro roli `EDITOR`.

### 5.2 Konfigurace

**ModuleConfig** — viz §4.

**SiteSettings** (singleton `id = 1`)
`siteName`, `logoPath`, `faviconPath`, `defaultLocale` (`cs`), `timezone` (`Europe/Prague`), `appearance` (JSON tokenů a `defaultTheme`: `light` \| `dark` \| `system`), `updatedAt`, `updatedById`.

**QuickLink**
`id`, `scope` (`GLOBAL` \| `USER`), `userId` (nullable, povinné u `USER`), `title`, `url` (validace `isSafeLinkUrl`), `icon` (allowlist Lucide), `isForced` (jen `GLOBAL`; uživatel skryje jen nevynucené), `sortOrder`. Cílení GLOBAL odkazů přes `ContentAudience` typ `QUICK_LINK`. Skrytí nevynuceného firemního odkazu: `QuickLinkDismissal`.

**DashboardLayout**
`id`, `scope` (`GLOBAL` \| `ROLE` \| `USER`), `userId` (nullable), `role` (nullable), `widgets` (JSON pole `{ widgetKey, x, y, w, h, enabled }`), `updatedAt`.

PostgreSQL považuje `NULL` v unikátním indexu za navzájem různé, proto se výchozí layout nesmí opírat o `userId = null` bez dalšího klíče. Pravidla:

- `GLOBAL`: `userId` i `role` jsou `NULL`. Právě jeden řádek — částečný unikátní index `WHERE scope = 'GLOBAL'`.
- `ROLE`: `role` je vyplněná, `userId` je `NULL`. Unikát `(scope, role)` přes částečný index `WHERE scope = 'ROLE'`.
- `USER`: `userId` je vyplněné. Unikát `(scope, userId)` přes částečný index `WHERE scope = 'USER'`.
- Seed založí právě jeden `GLOBAL` layout.

### 5.3 Taxonomie a obsah

**Category**
`id`, `slug`, `name`, `description`, `sortOrder`, `isActive`.
Počáteční: HR, IT, BOZP, Finance, Akce, Metodika, Novinky (`docs/03-ia-and-taxonomy.md`).

**Tag**
`id`, `slug` (lowercase, bez diakritiky), `name` (zobrazovaný), `createdAt`.
Unikát: `slug`. Max 5 štítků na položku.

**Article**
`id`, `title`, `slug`, `perex`, `body` (BlockNote JSON), `status` (`DRAFT` \| `PUBLISHED` \| `ARCHIVED`), `categoryId`, `authorId`, `isMandatory`, `version` (integer, start `1`), `publishedAt`, `coverPath`, `createdAt`, `updatedAt`, `deletedAt`.
Při podstatné úpravě publikovaného povinného článku se `version` zvýší o 1. Podstatná úprava = změna `body`, `title` nebo `isMandatory` po publikaci. Kosmetická změna perexu nebo kategorie verzi nezvyšuje, pokud ADMIN výslovně nezvolí „vyžadovat nové potvrzení“.

**ArticleTag** — `articleId`, `tagId`.

**ContentAudience** (cílení skupin, společné pro článek, dokument, merch, widget, rychlý odkaz)
`id`, `entityType` (`ARTICLE` \| `DOCUMENT` \| `PAGE` \| `FORM` \| `MERCH_PRODUCT` \| `DASHBOARD_WIDGET` \| `QUICK_LINK`), `entityId`, `groupId`.
Vyhodnocení: `docs/04-rbac-abac-matrix.md`. Žádný řádek v kategorii = kategorie neomezuje.

**ReadReceipt**
`id`, `userId`, `articleId`, `articleVersion`, `readAt`, `userAgent`, `ipHash`.
Unikát: `(userId, articleId, articleVersion)`. Záznam vzniká až po potvrzení povinného modalu, ne při pouhém zobrazení náhledu.
Povinný modal se znovu ukáže, pokud pro aktuální `Article.version` neexistuje receipt daného uživatele. Odložení po 10 s receipt nezapisuje; banner zůstává a modal se vrátí po admin intervalu.

**Document**
`id`, `title`, `description`, `categoryId`, `fileName`, `mimeType`, `byteSize`, `storagePath`, `checksumSha256`, `status`, `uploadedById`, `createdAt`, `updatedAt`, `deletedAt`.
Povolené typy pro RAG: PDF, DOCX, XLSX, TXT.
`storagePath` je relativní cesta uvnitř `UPLOAD_DIR`, nikdy pod `public/`. Stažení jen přes `/api/v1/documents/[id]/download`.

**Page** (statická stránka mimo aktuality, Fáze 3)
`id`, `title`, `slug`, `body` (BlockNote JSON), `status`, `authorId`, `publishedAt`, `createdAt`, `updatedAt`, `deletedAt`.
Cílení přes `ContentAudience` (`entityType = PAGE`). URL `/stranky/[slug]`.

**FormDefinition** (jednoduchý formulář v BlockNote, Fáze 3)
`id`, `title`, `slug`, `body` (BlockNote JSON včetně jednoduchých polí: text, checkbox, výběr), `status`, `authorId`, `createdAt`, `updatedAt`, `deletedAt`.
Cílení přes `ContentAudience` (`entityType = FORM`).

**FormSubmission**
`id`, `formId`, `userId`, `payload` (JSON odpovědí), `createdAt`.
Odeslat smí jen přihlášený uživatel v audience. Export odpovědí: `ADMIN`, nebo `EDITOR` s `documents.canManage`.

**DocumentTag** — `documentId`, `tagId`.

**DocumentChunk**
`id`, `documentId` (nullable), `articleId` (nullable), `chunkIndex`, `content`, `tokenCount`, `embedding` (`vector`, dimenze dle `GEMINI_EMBEDDING_DIMENSIONS`), `metadata` (JSON: stránka, nadpis), `createdAt`.
Právě jeden zdroj: dokument nebo článek. Index pgvector (HNSW nebo IVFFlat) + filtr oprávnění **před** nebo **uvnitř** dotazu, nikdy až po vrácení surových chunků klientovi.

### 5.4 Merch

**MerchProduct**
`id`, `name`, `slug`, `description`, `creditPrice` (celková cena v kreditech), `imagePath`, `isActive`, `createdAt`, `updatedAt`.
Sklad a volitelný obrázek varianty žijí na `MerchProductVariant`. Obrázky leží v `UPLOAD_DIR`, servírují se přes `/api/v1/merch/products/[id]/image`.

**MerchProductVariant**
`id`, `productId`, `sku` (unikátní), `size` (nullable, UI a API při zápisu vyžadují vyplněnou velikost nebo objem, např. `XS`–`XXL`, `UNI`, `350 ml`), `color` (nullable, UI a API při zápisu vyžadují vyplněnou barvu, včetně `bez barvy / uni`), `stock` (>= 0), `imagePath`, `isActive`.
Unikátní kombinace `(productId, COALESCE(size,''), COALESCE(color,''))`. U každého produktu i varianty lze vždy zadat barvu i velikost / objem; katalog používá popisky „Barva“ a „Velikost / objem“.

**MerchCreditLedger**
`id`, `userId`, `delta`, `reason`, `orderId` (nullable), `createdAt`, `createdById`.

**MerchOrder**
`id`, `userId`, `status` (`PENDING_CONFIRMATION` \| `CONFIRMED` \| `FULFILLED` \| `CANCELLED`), `creditsSpent`, `cashTopUpCzk`, `creditToCzkRateSnapshot`, `payrollDeductionConsent` (boolean, povinné `true` při doplatku > 0), `payrollDeductionConsentAt`, `payrollDeductionConsentTextVersion`, `cancelledAt`, `cancelledReason`, `createdAt`, `updatedAt`.
Doplatek se počítá dynamicky za celou objednávku: chybějící kredity × kurz z `ModuleConfig.settings.creditToCzkRate` modulu `merch`.

**MerchOrderItem**
`id`, `orderId`, `productId`, `variantId`, `quantity` (> 0), `selectedSize`, `selectedColor`, `skuSnapshot`, `unitCreditPrice`.

Bez platební brány. Doplatek = výslovný souhlas se srážkou ze mzdy.

### 5.5 Provoz

**AuditLog**
`id`, `actorId`, `action`, `entityType`, `entityId`, `payload` (JSON, bez tajemství), `ipHash`, `createdAt`.
Povinné akce: změna role, změna skupin, publish článku, povinné čtení, export ReadReceipt, objednávka merch, změna ModuleConfig, RAG admin zásah.

**Notification**
`id`, `userId`, `type`, `title`, `body`, `href`, `readAt`, `createdAt`.

**IntegrationSyncState**
`id`, `adapterKey` (`giriton` \| `calendar` \| `adfs`), `lastSuccessAt`, `lastError`, `cursor`.

## 6. Jednotný JSON formát REST API chyb

Všechny chybové odpovědi `/api/*` (web i budoucí mobil) mají stejný tvar. Úspěch vrací data přímo nebo `{ "data": ..., "meta": ... }` dle endpointu; chyba vždy:

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "K tomuto obsahu nemáte oprávnění.",
    "details": [
      { "field": "articleId", "issue": "audience_mismatch" }
    ],
    "requestId": "9f3c2a1e-6b70-4c2a-9d11-0a8e4b7c1234"
  }
}
```

Pravidla:

- `code`: stabilní strojový kód (`UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `MODULE_DISABLED`, `VALIDATION_ERROR`, `CONFLICT`, `RATE_LIMITED`, `INTEGRATION_UNAVAILABLE`, `INTERNAL_ERROR`).
- `message`: česky, bezpečné pro UI, bez stack trace a bez interních cest.
- `details`: pole, může být prázdné; u validace položky s `field` a `issue`.
- `requestId`: UUID, stejné v logu a v `AuditLog` kde dává smysl.
- HTTP mapování: 401 `UNAUTHENTICATED`, 403 `FORBIDDEN`, 404 `NOT_FOUND` i `MODULE_DISABLED`, 409 `CONFLICT`, 422 `VALIDATION_ERROR`, 429 `RATE_LIMITED`, 503 `INTEGRATION_UNAVAILABLE`, 500 `INTERNAL_ERROR`.
- Mobilní klient se řídí `code`, ne textem `message`.

## 7. Auth režimy

- `AUTH_MODE=DEV`: lokální přepínač rolí a testovacích identit (bez ADFS). Jen mimo produkci.
- `AUTH_MODE=ADFS`: OIDC proti firemnímu ADFS. Mapování skupin → `GroupDefinition`.
- Session v Redis. Cookie `Secure`, `HttpOnly`, `SameSite=Lax` (produkce za TLS).
- Od Fáze 1 čte identitu každý handler přes jeden helper `getCurrentUser(req)`. Dnes vrací uživatele ze session cookie. Stejný helper později přijme `Authorization: Bearer` pro mobilní aplikaci, bez duplicitní logiky v routách.

## 8. RAG (shrnutí)

- Embedding i chat: Gemini Developer API, modely z `.env`.
- Index: články + přílohy PDF/DOCX/XLSX/TXT → `DocumentChunk`.
- Dotaz vždy filtruje `ModuleConfig.chatbot`, roli, ABAC cílení a publikovaný stav. Detail: `docs/04` a `docs/05`.

## 9. Testy od Fáze 1

Od Fáze 1 existuje `npm test` (Vitest, případně `tsx` runner). Minimální sada:

- `canAccessContent` nad případy C0–C8 a identitami T1–T5
- normalizace štítků (slug bez diakritiky, duplicita, max 5)
- mzdový souhlas (doplatek > 0 bez souhlasu = odmítnutí)
- RAG filtrace (T3 nedostane chunk z C4)

Fáze 0 `npm test` ještě nevyžaduje.

## 10. Co tato základna ještě neobsahuje

Aplikační kód, `package.json`, Prisma schéma jako soubor a `globals.css` vzniknou ve Fázi 0 podle `docs/06-build-plan.md`. Tokeny jsou připravené v `brand/tokens.css`.
