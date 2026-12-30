---
name: testing-and-regression-qa
description: "Navrhuje, doplňuje a ověřuje unit a integrační testy ve Vitestu, regresní scénáře RBAC/ABAC, API routy, souběžnost a čistotu testovacích dat. Použij při psaní nebo opravě testů v tests/, konfiguraci vitest.config.*, zavádění testovací izolace a ověřování regresí po opravách chyb. Nepoužívej pro čisté úpravy CSS tokenů ani produkční deploy na RHEL."
---

# Testování a regresní QA

## Závazný zdroj pravdy

- `docs/04-rbac-abac-matrix.md` (identity T1–T5, případy C0–C8)
- `docs/06-build-plan.md` (verifikační checklisty fází)
- `docs/DIAGNOSTIKA-2026-12-30.md` (§5.4 `vitest.config.ts`, §8 Testy a pokrytí)
- `vitest.config.ts`, `tests/*.test.ts`, `tests/rag-fixtures.ts`

## Postup

1. Pro každou opravu bezpečnostní chyby, API routy nebo doménové logiky napiš nejprve cílený regresní test, který původní chybu prokazatelně zachytí.
2. Odděluj čisté unit testy (bez DB/Redis, deterministické a okamžité) od integračních testů (DB/Redis/HTTP route handlery).
3. Při testování API rout vždy ověřuj všechny fail-closed větve:
   - `401 UNAUTHENTICATED` bez session a pro neaktivního uživatele,
   - `403 FORBIDDEN` pro nedostatečnou roli / chybějící `EditorPermission` (např. `canView` nesmí zapsat),
   - `404 MODULE_DISABLED` při vypnutém modulu a `404 NOT_FOUND` pro cizí ABAC obsah (C4: T1 vs. T3) a neplatné UUID,
   - `422 VALIDATION_ERROR` a bezpečnostní hlavičky (`nosniff`, `Cache-Control: private, no-store`, `CSP: sandbox` u binárních odpovědí).
4. U kritických peněžních/skladových toků (merch objednávky, kredity, storno) testuj souběžné požadavky přes `Promise.all(...)`.
5. Každý integrační test musí po sobě v `afterEach`/`afterAll` (v bloku `try/finally`) spolehlivě vrátit mutovaný stav (`ModuleConfig`, `User`, `EditorPermission`, vytvořené záznamy a soubory v `UPLOAD_DIR`).
6. Při úpravě `vitest.config.*` na Vitest 5 / Vite 8 řeš ESM kompatibilitu (`vitest.config.mts` + `import.meta.dirname` místo CJS `__dirname`, aby nepadalo varování `configLoader: 'native'`).

## Tvrdé hranice

POVINNÉ:

- Testovat reálné `T1`–`T5` a `C0`–`C8` scénáře i negativní (fail-closed) větve.
- Deterministické mocky pro externí služby (`*_MODE=mock`), žádné volání živých externích API v `npm test`.
- Kompletní úklid dočasných DB záznamů, Redis klíčů a testovacích souborů na disku v `finally`.
- Verifikace kompletní sadou: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`.

ZAKÁZÁNO:

- Obcházet padající test přes `test.skip`, změkčení aserce nebo smazání negativního scénáře.
- Spouštět integrační testy proti produkční databázi.
- Zanechávat po testu vypnuté moduly v `ModuleConfig`, pozměněné role/jména `T1`–`T5` nebo osiřelé soubory v `uploads/`.
- Používat `@ts-ignore` nebo `any` v testech pro potlačení typové chyby aplikace.

## Typické pasti

- Všech 15 integračních testů sdílí jednu DB (`fileParallelism: false`) — chybějící `try/finally` při pádu jednoho testu rozbije následující testovací soubory.
- Přejmenování `vitest.config.ts` na `.mts` bez nahrazení `__dirname` za `import.meta.dirname` způsobí `ReferenceError`.
- `revalidatePath` v route handlerech mimo Next.js request musí projít přes `safeRevalidate()` (`src/lib/revalidate-portal.ts`), jinak test routy spadne.
- Pouhé otestování `401` bez session nestačí — u médií a downloadů je nutné testovat i autentizovaný ABAC průchod (`200` pro T1 vs. `404` pro T3) a response hlavičky.

## Ověření před dokončením

- [ ] Nové/opravené chování má pozitivní i negativní (fail-closed) testy
- [ ] Žádný test nenechává zbytkový stav v DB, Redis ani `uploads/`
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`
- [ ] `npm test` (bez nečekaných varování)

## Kdy se zastavit a zeptat uživatele

- Testy potřebují zavést samostatnou testovací DB (`DATABASE_URL_TEST`) nebo Playwright E2E infrastrukturu (nové závislosti).
- Běžící lokální PostgreSQL/Redis není dostupná a úkol vyžaduje ověření integračních testů.
- Regresní test odhalí rozpor mezi kódem a `docs/01–06.md` a je potřeba potvrdit, co je zamýšlené chování.
