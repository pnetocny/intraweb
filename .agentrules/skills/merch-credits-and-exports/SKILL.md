---
name: merch-credits-and-exports
description: "Řídí merch e-shop, varianty, kreditový ledger, souhlas se srážkou ze mzdy, transakční sklady a CSV exporty. Použij při úpravách katalogu merche, variant, obrázků produktů, objednávek, kreditů, storna/refundu a všech CSV exportů v projektu. Nepoužívej pro redakční články/stránky, RAG chatbot ani Podman konfiguraci."
---

# Merch, kredity a CSV exporty

## Závazný zdroj pravdy

- `docs/01-architecture.md` (`MerchProduct`, `MerchProductVariant`, `MerchCreditLedger`, `MerchOrder`, `MerchOrderItem`)
- `docs/04-rbac-abac-matrix.md` (merch oprávnění, mzdový souhlas, CSV exporty)
- `src/features/merch/`, `src/lib/csv.ts`, `src/lib/prague-time.ts`
- `.agentrules/rules/20-security-permissions.md`

## Postup

1. Ve všech merch API routách ověř `requireUser(req)`, `requireModule("merch")` a oprávnění (`canViewMerchAdmin`, `canManageMerchCatalog`, `canManageMerchOrders`, nebo `ADMIN` pro úpravu kreditů a mzdový export).
2. Katalog pro čtenáře filtruj na `status === "ACTIVE"`, `deletedAt === null`, aktivní varianty (`isActive === true`) a ABAC (`canReaderAccessMerchProduct`).
3. Výpočet ceny a doplatku dělej deterministicky přes `computeMerchCheckout()` (`src/features/merch/merch-pricing.ts`) s aktuálním kurzem `creditToCzkRate`.
4. Při vytváření objednávky (`placeMerchOrder`), stornu/refundu i úpravě kreditů (`adjustCredits`) drž transakci s pesimistickým zámkem `SELECT ... FOR UPDATE` na `User` a dotčených `MerchProductVariant`, aby nedošlo k oversellu skladu ani double-spendu kreditů.
5. Při `cashTopUpCzk > 0` povinně ověř `validateMerchPayrollConsent()` — souhlas smí potvrdit výhradně sám objednávající (`actor.id === orderUserId`) a ulož `payrollDeductionConsentAt`, `payrollDeductionConsentTextVersion` a snapshot kurzu `creditToCzkRateSnapshot`.
6. Obrázky produktů a variant ukládej výhradně do `UPLOAD_DIR` mimo `public/` (`isPathInsidePublicDir`), přijímej jen bezpečné rastrové formáty s kontrolou magic bytes (žádné inline nechráněné `.svg`) a servíruj s `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` a `Cache-Control: private, no-store`.
7. Všechny CSV exporty (mzdový export, povinné čtení, formuláře, články, dokumenty) generuj výhradně přes `toCsv()` (`src/lib/csv.ts`) s `formatPragueDateTime()` (`Europe/Prague`) a vracej hlavičky `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` a `Cache-Control: private, no-store`.

## Tvrdé hranice

POVINNÉ:

- Zůstatek kreditů je vždy odvozen ze součtu `MerchCreditLedger.delta` (auditovatelný append-only ledger).
- Transakční `FOR UPDATE` zámky při odečtu skladu a kreditů i při idempotentním stornu/refundu.
- Souhlas se srážkou ze mzdy jen od samotného objednávajícího a povinný při `cashTopUpCzk > 0`.
- Zákaz trvalého smazání produktu/varianty s historickou objednávkou (pouze deaktivace/archivace).
- Každý CSV export: UTF-8 BOM (`\uFEFF`), `;`, `Europe/Prague`, ochrana formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) a `nosniff`.

ZAKÁZÁNO:

- Objednat nebo potvrdit srážku ze mzdy za jiného uživatele.
- Přepisovat historii `MerchCreditLedger` nebo vracet kredity dvakrát při opakovaném stornu.
- Servírovat nahrané `.svg` obrázky merche inline bez sandbox CSP nebo bez magic-byte validace.
- Generovat CSV ručním `join(",")` mimo `src/lib/csv.ts` nebo formátovat časy v UTC místo `Europe/Prague`.

## Typické pasti

- Souběžné objednávky na poslední kus skladem (`stock = 1`) musí jedna vyhrát a druhá vrátit `409 OUT_OF_STOCK`.
- Změna kurzu nebo ceny mezi náhledem a odesláním objednávky musí vrátit `409 CONFLICT` s aktuální kalkulací.
- Při úpravě produktů/variant vracej `403 FORBIDDEN` při chybě oprávnění (ne zaměnitelný `400`/`422`).
- Archivační akce objednávek nesmí archivovat nevyřízené `CONFIRMED` objednávky.

## Ověření před dokončením

- [ ] Transakce drží `FOR UPDATE`, souběžné objednávky nepřekročí sklad ani kredity
- [ ] Doplatek > 0 bez souhlasu nebo za jiného uživatele je odmítnut
- [ ] Storno je idempotentní (refund kreditů i vrácení skladu proběhne nejvýše jednou)
- [ ] Obrázky produktů nemají SVG XSS a jsou mimo `public/`
- [ ] CSV export má BOM, `;`, `Europe/Prague`, formula escaping a `X-Content-Type-Options: nosniff`
- [ ] `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`

## Kdy se zastavit a zeptat uživatele

- Změna znění nebo verze textu souhlasu se srážkou ze mzdy (`MERCH_CONSENT_TEXT_VERSION` — vyžaduje HR/právní schválení).
- Změna sloupců nebo formátu mzdového CSV exportu (napojení na mzdový systém).
- Změna pravidel záporného kreditového zůstatku při ručním zásahu `ADMIN`.
