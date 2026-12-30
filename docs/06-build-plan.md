# 06 — Implementační plán (Fáze 0–6)

Deterministický checklist. Každá fáze má vstupy, výstupy, akceptaci a verifikaci.
Aplikační kód se v úvodní základně ještě negeneroval. Další práce začíná Fází 0.

## Navázání v novém okně chatu

1. Otevřete workspace `intraweb`.
2. Napište: `Pokračuj Fází N podle docs/06-build-plan.md. Nejdřív ověř, že předchozí fáze má splněná akceptační kritéria.`
3. Agent musí přečíst `docs/01`–`docs/06`, `.cursor/rules/` a příslušný skill.
4. Nesmí přeskočit fázi, instalovat Vertex AI, ani commitovat, dokud o commit výslovně nepožádáte.
5. Na konci fáze spustí povinnou verifikaci a vypíše, co je `[x]` a co zůstává `[ ]`.

Povinné příkazy po každé fázi, která už má `package.json`:

```
npx tsc --noEmit
npm run lint
npm run build
```

Od Fáze 1 navíc:

```
npm test
```

Dokud `package.json` neexistuje (tato základna), ověřuje se existence a formát souborů základny.

---

## Fáze 0 — Scaffold, tokeny, kvalita, kontejnery

- [x] Fáze 0

**Vstupy:** `docs/01`–`06`, `brand/tokens.css`, `.editorconfig`, `.gitattributes`, `.gitignore`.

**Výstupní soubory:**
`package.json`, `tsconfig.json` (`strict: true`), `next.config.ts`, konfigurace Tailwindu odpovídající nainstalované verzi (u v4 bez vnuceného `tailwind.config.*`), `src/app/globals.css` (tokeny 1:1 z `brand/tokens.css`), `src/app/layout.tsx`, `src/app/page.tsx` (dočasná česká stránka „Intraweb — Fáze 0“), `.env.example`, `Dockerfile`, `compose.yaml`, `eslint` config, `components.json` (shadcn), PWA manifest placeholder jen pokud bez falešných slibů offline.

**Akceptace:**
- Next.js App Router + TS strict běží lokálně.
- `globals.css` obsahuje všechny sémantické tokeny z `docs/02`, žádné jiné hex v komponentách.
- Tailwind konfigurace odpovídá skutečně nainstalované major verzi.
- `.env.example` obsahuje klíče z `docs/05` včetně `UPLOAD_DIR`, bez tajemství.
- Dockerfile: multi-stage, non-root, LF. `compose.yaml`: app + PostgreSQL 16/pgvector + Redis, upload volume `UPLOAD_DIR` s `:Z`. Přílohy nepatří do `public/`.
- Žádný Vertex AI.

**Verifikace:**
- `npx tsc --noEmit`, `npm run lint`, `npm run build`
- kontrola LF u `Dockerfile`, `compose.yaml`, `*.sh`
- `AUTH_MODE=DEV` v `.env.example`

---

## Fáze 1 — Databáze, seed, auth DEV, oprávnění

- [x] Fáze 1

**Vstupy:** hotová Fáze 0, `docs/01`, `docs/04`.

**Výstupní soubory:**
`prisma/schema.prisma` (entity z `docs/01` včetně `ModuleConfig`, `GroupDefinition`, `Article.version`, `ReadReceipt.articleVersion`, `Category`, `Tag`, `Document`, `DocumentChunk`, `MerchProduct`, `MerchOrder`, `DashboardLayout.scope`, `SiteSettings`, `AuditLog`), migrace s částečnými unikátními indexy pro `DashboardLayout`, `prisma/seed.ts` (kategorie, skupiny, identity T1–T5, moduly, jeden `GLOBAL` layout), `src/lib/db.ts`, `src/lib/auth.ts`, `src/lib/current-user.ts` (`getCurrentUser(req)`), `src/lib/permissions.ts`, `src/lib/modules.ts`, `src/lib/api-error.ts`, testy a skript `npm test`.

**Akceptace:**
- pgvector extension, `DocumentChunk.embedding`.
- Seed vytvoří T1–T5 a obsah C0–C8.
- `canAccessContent` projde tabulku z `docs/04`.
- Jednotný JSON error formát.
- `AUTH_MODE=DEV` přepíná T1–T5; `ADFS` v této fázi může být jen kostra adaptéru bez produkčního secretu.
- Všechny chráněné handlery čtou uživatele přes `getCurrentUser(req)`.
- `DashboardLayout` má právě jeden `GLOBAL` řádek; duplicitní `NULL` layout nelze vložit.
- `npm test` pokrývá `canAccessContent`, normalizaci štítků, mzdový souhlas a RAG filtraci (RAG filtr může být zatím čistá funkce bez Gemini).

**Verifikace:**
- `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`
- seed + kontrola případů C4 (T1 ALLOW, T3 DENY) a C6 (T2 ALLOW, T1 DENY)
- request bez session na chráněné API → 401

---

## Fáze 2 — Layout, design systém, navigace, moduly

- [x] Fáze 2

**Vstupy:** Fáze 1, `docs/02`, `docs/03`, skill `ui-design-system`, `information-architecture-ux`.

**Výstupní soubory:**
`src/components/layout/*` (TopBar 56 px, Sidebar 240/64, MobileNav, BottomBar), `src/components/ui/*`, stránky shellu, Ctrl+K command, admin Nastavení → Moduly a Vzhled (základ), načítání `ModuleConfig`.

**Akceptace:**
- Desktop / tablet / mobil dle wireframe.
- Mobilní spodní lišta: Domů, Aktuality, Lidé, Více.
- Existují cesty `/prihlaseni` a `/asistent` (asistent až s modulem `chatbot`; ve Fázi 2 stačí chráněná kostra stránky).
- Vypnutý modul zmizí z menu.
- České texty s diakritikou, tokeny bez hardcoded hex.
- Prázdné / loading / error stavy existují jako sdílené komponenty.

**Verifikace:**
- `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`
- ruční nebo browser kontrola šířek 375 / 768 / 1280
- role T2 nevidí admin Nastavení; T5 ano

---

## Fáze 3 — Obsahové moduly: Aktuality, Dokumenty, Lidé, Dashboard, stránky a formuláře

- [x] Fáze 3

**Vstupy:** Fáze 2, `docs/03`, `docs/04`, skill `taxonomy-and-tagging`.

**Výstupní soubory:**
`src/features/news`, `documents`, `people`, `dashboard`, `search`, `pages`, `forms`; BlockNote u článku, statické stránky i jednoduchého formuláře; upload PDF/DOCX/XLSX/TXT do `UPLOAD_DIR`; `GET /api/v1/documents/[id]/download`; kategorie a štítky; povinný modal + `ReadReceipt` s `articleVersion`; globální CSV export pro ADMIN (a od `v0.4.0` per-článkový CSV export i pro autora či editora s `news.canManage`/`canViewReceipts`), s escapováním formula injection a `X-Content-Type-Options: nosniff`.

**Akceptace:**
- Max 5 štítků, slug bez diakritiky, duplicita se sloučí na existující slug.
- Slučování globálních štítků smí jen `ADMIN`.
- Povinný modal: prvních 10 s nelze odložit; poté `Připomenout později` zavře modal bez zápisu `ReadReceipt`. Stálý horní banner zůstává, dokud zpráva není potvrzená. Po zvýšení `Article.version` se modal ukáže znovu. Interval opakování nastavuje jen `ADMIN`.
- T1 vidí C4, T3 nevidí C4.
- Příloha mimo audience nebo bez session se nestáhne; soubor není dostupný z `public/`.
- Statické stránky `/stranky/[slug]` a jednoduché BlockNote formuláře fungují včetně audience.
- Dashboard povinné widgety + volitelné dle modulů.
- Vyhledávání respektuje modul i audience.
- CSV buňky začínající `=`, `+`, `-`, `@` jsou escapované.

**Verifikace:**
- `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`
- scénář T1 vs T2 vs T5 u článku C4 a povinného čtení
- pokus o 6. štítek → validační chyba
- T3 stáhne dokument cílený na DID+Zlín → 404; T1 stáhne úspěšně
- EDITOR bez ADMIN nesloučí globální štítek a nestáhne CSV ReadReceipt

---

## Fáze 4 — Integrace: Giriton, Kalendář, Slack, ADFS příprava

- [x] Fáze 4

**Vstupy:** Fáze 3, `docs/05`, skill `integrations-adapter`.

**Výstupní soubory:**
`src/lib/adapters/giriton`, `calendar`, `slack`, `adfs`; stránky Docházka a Kalendář; Slack při povinné publikaci a merch objednávce (merch UI může být ještě stub, webhook kontrakt hotový); `.env.example` doplněné.

**Akceptace:**
- Výchozí `*_MODE=mock`, deterministická data, štítek ukázkových dat.
- Live režim bez tajemství selže bezpečně.
- Výpadek integrace neshodí layout.
- ADFS mapování skupin fail-closed.

**Verifikace:**
- `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`
- mock Giriton pro T1/T2/T3
- Slack mock zapíše událost, publikace zůstane platná i při simulované chybě

---

## Fáze 5 — Merch, kredity, souhlas se srážkou, notifikace

- [x] Fáze 5

**Vstupy:** Fáze 4, `docs/04` §6.

**Výstupní soubory:**
`src/features/merch`, ledger kreditů, objednávka, souhlas, admin sklad, in-app notifikace, Slack merch.

**Akceptace:**
- Bez platební brány.
- Doplatek > 0 vyžaduje výslovný souhlas objednávajícího.
- Souhlas nelze udělit za jiného.
- Produkt mimo audience není v katalogu ani v API.
- Před implementací potvrdit varianty/velikosti merche (S–XXL) a zda jde o pevný split kredit/Kč, nebo dynamický převod.
- Objednávku provést v DB transakci se serverovým výpočtem ceny.

**Verifikace:**
- `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`
- T2 objedná s doplatkem: bez checkboxu chyba, s checkboxem `CONFIRMED`
- T1 nevidí produkt cílený jen na EPA

---

## Fáze 6 — RAG chatbot, PWA, ADFS produkce, hardening Podman

- [x] Fáze 6

**Vstupy:** Fáze 5, `docs/04` §4, `docs/05` §5, skills `rag-document-pipeline`, `podman-rhel-qa`.

**Výstupní soubory:**
`src/lib/rag`, `src/lib/adapters/gemini`, `src/features/chatbot`, celostránkový `/asistent`, extrakce PDF/DOCX/XLSX/TXT z `UPLOAD_DIR`, chunk + embedding, plovoucí tlačítko, PWA manifest + service worker (jen bezpečné cache shellu), produkční `AUTH_MODE=ADFS` dokumentace v `deploy/`, kontrola non-root a `:Z` u `UPLOAD_DIR`.

Statické `Page` a `FormDefinition` nejsou součástí `DocumentChunk` FK a jsou mimo rozsah této fáze.

**Akceptace:**
- Gemini Developer API, modely z `.env`, žádný Vertex.
- RAG nevrátí chunk z C4 uživateli T3.
- Vypnutý chatbot zmizí z UI, `/asistent` i API.
- Image běží jako non-root, konce řádků LF, SELinux `:Z` na upload volume.
- V RAG SQL dotazu filtrovat `PUBLISHED`, zapnutý modul a `ContentAudience` ještě před `ORDER BY embedding <=> ... LIMIT k`.
- Ohlídat shodu dimenze embedding modelu s `vector(768)`.

**Verifikace:**
- `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`
- RAG test T1 vs T3 nad C4
- `podman build` / compose smoke (pokud je prostředí dostupné); jinak kontrola Dockerfile a compose proti `docs` a skillu
- produkční compose nesmí mít `AUTH_MODE=DEV`

---

## Stav této základny

- [x] Dokumentace `docs/01`–`06`
- [x] Pravidla, skilly, editorconfig, gitattributes, gitignore
- [x] `brand/README.md` a dočasné tokeny
- [x] Fáze 0
- [x] Fáze 1
- [x] Fáze 2
- [x] Fáze 3
- [x] Fáze 4
- [x] Fáze 5
- [x] Fáze 6
