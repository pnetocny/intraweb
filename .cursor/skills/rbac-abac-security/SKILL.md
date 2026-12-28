---
name: rbac-abac-security
description: "Prosazuje fail-closed RBAC a ABAC intrawebu včetně RAG, ReadReceipt, downloadu příloh a merch souhlasu. Použij při API handlerech, permissions.ts, cílení obsahu, stahování souborů mimo public/, CSV exportu, editor práv, povinného čtení a objednávek. Nepoužívej pro čistý vizuál, taxonomii štítků ani Podman build."
---

# RBAC a ABAC

## Závazný zdroj pravdy

- `docs/04-rbac-abac-matrix.md`
- `docs/01-architecture.md` (chyby API, entity)
- `docs/03-ia-and-taxonomy.md` (vrstva modulu vs. matice)

## Postup

1. Načti uživatele jen přes `getCurrentUser(req)` a ověř `user.isActive`. Jinak 401 / odepřít.
2. Ověř `ModuleConfig`. Vypnutý modul → 404 `MODULE_DISABLED`.
3. Ověř roli a u EDITOR záznam `EditorPermission` pro daný modul a akci.
4. Pro obsah zavolej `canAccessContent(user, targetGroups)` podle pseudokódu v `docs/04`.
5. Čtenářský pohled a RAG pustí jen `PUBLISHED` v audience.
6. U `GET /api/v1/documents/[id]/download` ověř stejný filtr. Soubor čti jen z `UPLOAD_DIR`, nikdy z `public/`.
7. ReadReceipt zapiš jen pro aktuálního usera po explicitním potvrzení a s `articleVersion`.
8. CSV export escapuj buňky začínající `=`, `+`, `-`, `@`.
9. Merch s doplatkem vyžaduj souhlas objednávajícího.
10. Chybu vrať ve formátu z `docs/01`. Cizí skrytý obsah → 404.

## Tvrdé hranice

POVINNÉ:

- Fail-closed při jakékoli nejistotě.
- AND mezi `position` / `division` / `location`, OR uvnitř kategorie, prázdná kategorie = všichni.
- Stejný filtr v RAG **před** předáním kontextu modelu.
- CSV ReadReceipt a audit jen ADMIN.
- Download přílohy jen po autorizaci; soubory leží mimo `public/`.
- CSV hodnoty začínající `=`, `+`, `-`, `@` prefixuj apostrofem nebo jiným bezpečným escapováním.
- Testovací identity T1–T5 a případy C0–C8.

ZAKÁZÁNO:

- Spoléhat na skryté tlačítko v UI.
- Načíst RAG top-k a teprve potom filtrovat.
- Potvrdit čtení nebo mzdový souhlas za jiného.
- `AUTH_MODE=DEV` v produkci.
- ADMIN chat, který cituje drafty nebo cizí audience.
- Servírovat upload přes statickou cestu v `public/` nebo bez `canAccessContent`.
- Vracet CSV bez ochrany proti formula injection.

## Typické pasti

- T1 (TL DID Zlín) vidí C4, T3 (Emp DID Brno) ne — AND s lokací.
- T2 (Emp EPA Ostrava) vidí C6, T1 ne.
- Prázdné cílení C0 vidí všichni aktivní uživatelé.
- Windows DEV přepínač rolí nesmí zůstat v RHEL compose.

## Ověření před dokončením

- [ ] C4: T1 ALLOW, T3 DENY
- [ ] C6: T2 ALLOW, T1 DENY
- [ ] Bez session chráněné API → 401
- [ ] Vypnutý modul → 404
- [ ] RAG T3 nedostane chunk C4
- [ ] Merch doplatek bez souhlasu neprojde
- [ ] Download bez práva → 404, soubor není v `public/`
- [ ] CSV export escapuje `=`, `+`, `-`, `@`
- [ ] `npm test`
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`

## Kdy se zastavit a zeptat uživatele

- Nová role nebo kategorie skupin mimo `docs/04`.
- Požadavek, aby ADMIN v RAG viděl vše bez audience.
- Nejasné mapování AD skupin na `position` / `division` / `location`.
- Export ReadReceipt má dostat i EDITOR.
