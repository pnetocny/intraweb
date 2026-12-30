---
description: "Fail-closed oprávnění, RBAC/ABAC, ModuleConfig, UPLOAD_DIR mimo public/, CSV ochrana, RAG a ReadReceipt podle docs/04."
globs: "src/app/api/**/*.ts, src/features/**/*, src/lib/permissions.ts, src/lib/uploads.ts, src/lib/media-uploads.ts, src/lib/csv.ts"
alwaysApply: false
---

# Bezpečnost a oprávnění

- Řiď se `docs/04-rbac-abac-matrix.md` a skillem `.agentrules/skills/rbac-abac-security/SKILL.md`.
- **Fail-closed:** Chybějící session, neaktivní uživatel (`isActive !== true`), vypnutý modul, neznámá role, chybějící `EditorPermission` nebo chyba skupin = vždy odepřít.
- **Každý API handler a Server Action:** Načti uživatele přes `requireUser(req)` / `getCurrentUser(req)`, ověř `ModuleConfig` (`requireModule`), roli / `EditorPermission` (rozlišuj read `canView` vs. write `canEdit`/`canManage`) a `canAccessContent`. Skrytí tlačítka v UI není bezpečnostní kontrola.
- **Soubory a média mimo `public/`:** Všechny uploady (`Document`, `MediaAsset`, merch obrázky) patří výhradně do `UPLOAD_DIR` mimo `public/` s kontrolou `isPathInsidePublicDir()`, path-traversal guardem a magic-byte validací. SVG uploady do intranetu nesmí být servírovány inline bez sandbox CSP (preferuj pouze rastrové JPEG/PNG/WebP). Download vždy až po `canAccessContent`, s `X-Content-Type-Options: nosniff` a `Cache-Control: private, no-store`.
- **CSV exporty:** Vždy přes `src/lib/csv.ts` (`toCsv`) — UTF-8 BOM (`\uFEFF`), oddělovač `;`, časová zóna `Europe/Prague` (`formatPragueDateTime`), ochrana proti formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) a hlavičky `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`.
- **ABAC a RAG:** Mezi kategoriemi (`position`, `division`, `location`) platí AND, uvnitř OR, prázdná kategorie = všichni. Stejný filtr platí v RAG **před** předáním kontextu LLM (i pro `ADMIN`).
- **Osobní potvrzení:** `ReadReceipt` lze zapsat jen za sebe po explicitním potvrzení. Merch souhlas se srážkou ze mzdy jen objednávající, povinný při doplatku > 0.
- **Chyby API:** Výhradně jednotný tvar `{ error: { code, message, details, requestId } }` (`src/lib/api-error.ts`). Cizí neveřejný obsah vrací `404`.
