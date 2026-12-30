---
name: rbac-abac-security
description: "Prosazuje fail-closed RBAC a ABAC intrawebu včetně RAG, ReadReceipt, downloadu příloh, médií, CSV exportu a merch souhlasu. Použij při API handlerech, Server Actions, permissions.ts, cílení obsahu, stahování souborů mimo public/, CSV exportu, editor práv, povinného čtení a objednávek. Nepoužívej pro čistý vizuál, taxonomii štítků ani Podman build."
---

# RBAC a ABAC

## Závazný zdroj pravdy

- `docs/04-rbac-abac-matrix.md`
- `docs/01-architecture.md` (chyby API, entity)
- `docs/03-ia-and-taxonomy.md` (vrstva modulu vs. matice)
- `.agentrules/rules/20-security-permissions.md`

## Postup

1. Načti uživatele jen přes `requireUser(req)` / `getCurrentUser(req)` a ověř `user.isActive`. Jinak `401 UNAUTHENTICATED`.
2. Ověř `ModuleConfig` přes `requireModule(...)`. Vypnutý modul → `404 MODULE_DISABLED`.
3. Ověř roli a u `EDITOR` konkrétní `EditorPermission` pro daný modul a akci (striktně rozlišuj čtení `canView` vs. zápis `canEdit`/`canPublish`/`canDelete`/`canManage`).
4. Pro obsah zavolej `canAccessContent(user, targetGroups)` podle pseudokódu v `docs/04`.
5. Čtenářský pohled a RAG pustí jen `PUBLISHED` v audience (bez `deletedAt`).
6. U download/media/merch-image endpointů ověř stejný ABAC filtr. Soubor čti jen z `UPLOAD_DIR` mimo `public/` (`isPathInsidePublicDir`), validuj magic bytes, zakazuj inline XSS (žádné nechráněné SVG), nastav `X-Content-Type-Options: nosniff` a `Cache-Control: private, no-store`.
7. `ReadReceipt` zapiš jen pro aktuálního uživatele po explicitním potvrzení a s `articleVersion`.
8. Každý CSV export veď přes `toCsv()` (`src/lib/csv.ts`) — BOM, `;`, `Europe/Prague`, formula escaping a `X-Content-Type-Options: nosniff`.
9. Merch s doplatkem vyžaduj souhlas objednávajícího (`validateMerchPayrollConsent`).
10. Chybu vrať přes `apiError()` z `src/lib/api-error.ts`. Cizí skrytý obsah → `404`.

## Tvrdé hranice

POVINNÉ:

- Fail-closed při jakékoli nejistotě.
- AND mezi `position` / `division` / `location`, OR uvnitř kategorie, prázdná kategorie = všichni.
- Stejný filtr v RAG **před** předáním kontextu modelu.
- Download příloh a obrázků jen po autorizaci; soubory leží mimo `public/`.
- CSV hodnoty začínající `=`, `+`, `-`, `@`, `\t`, `\r` escapuj apostrofem přes `src/lib/csv.ts`.
- Testovací identity T1–T5 a případy C0–C8.

ZAKÁZÁNO:

- Spoléhat na skryté tlačítko v UI.
- Povolit mutaci (např. workflow formuláře) jen na základě read-only práva `canView`.
- Načíst RAG top-k a teprve potom filtrovat.
- Potvrdit čtení nebo mzdový souhlas za jiného uživatele.
- `AUTH_MODE=DEV` v produkci.
- ADMIN chat, který cituje drafty nebo cizí audience.
- Servírovat upload z `public/`, bez `canAccessContent`, nebo servírovat nahrané SVG inline bez `Content-Security-Policy: sandbox`.

## Typické pasti

- T1 (TL DID Zlín) vidí C4, T3 (Emp DID Brno) ne — AND s lokací.
- T2 (Emp EPA Ostrava) vidí C6, T1 ne.
- Prázdné cílení C0 vidí všichni aktivní uživatelé.
- Kontrola `ModuleConfig` nesmí chybět ani na exportních, quick-links nebo media routách.
- UUID parametry validuj přes `isUuid()` před Prisma dotazem na `@db.Uuid`, jinak vrátíš 500 místo 404.

## Ověření před dokončením

- [ ] C4: T1 ALLOW, T3 DENY; C6: T2 ALLOW, T1 DENY
- [ ] Bez session chráněné API → 401; cizí/skrytý obsah → 404
- [ ] Vypnutý modul → 404 `MODULE_DISABLED` i na exportech a souvisejících endpointech
- [ ] RAG T3 nedostane chunk C4
- [ ] Merch doplatek bez souhlasu neprojde
- [ ] Download bez práva → 404, soubor mimo `public/`, žádné inline SVG XSS
- [ ] CSV export má BOM, `;`, `Europe/Prague`, formula escaping a `nosniff`
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`

## Kdy se zastavit a zeptat uživatele

- Nová role nebo kategorie skupin mimo `docs/04`.
- Požadavek, aby `ADMIN` v RAG viděl vše bez audience.
- Nejasné mapování AD skupin na `position` / `division` / `location`.
- Rozpor mezi `docs/04` a novým požadavkem (např. rozsah práv `EDITOR` u exportu `ReadReceipt`).
