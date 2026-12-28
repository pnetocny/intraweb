---
name: nextjs-prisma-architecture
description: "Drží architekturu Next.js App Router, Prisma a modulárních složek intrawebu. Použij při scaffoldu, schema.prisma, API routách, feature modulech, ModuleConfig a REST chybách. Nepoužívej pro vizuální detail, taxonomii štítků ani samotný Podman hardening."
---

# Next.js a Prisma architektura

## Závazný zdroj pravdy

- `docs/01-architecture.md`
- `docs/06-build-plan.md`
- `docs/04-rbac-abac-matrix.md` (kontroly v API)

## Postup

1. Drž strukturu `src/app`, `src/features/*`, `src/lib/*`, `src/components/*`.
2. Route handler nech tenký: `getCurrentUser(req)`, validace, feature, jednotná chyba.
3. Prisma schéma odvoď z konceptu v `docs/01`, včetně `ModuleConfig`, `DocumentChunk.embedding`, `Article.version`, `ReadReceipt.articleVersion` a `DashboardLayout.scope`.
4. Importy piš case-sensitive, cesty s `/`.
5. TypeScript `strict`. Žádné `any` bez důvodu v docs.
6. Vypnutý modul vypni v menu, search i API.
7. Postupuj podle aktuální fáze v `docs/06`. Nepřeskakuj.

## Tvrdé hranice

POVINNÉ:

- Entity z `docs/01`: `ModuleConfig`, `GroupDefinition`, `Article`, `ReadReceipt`, `Category`, `Tag`, `Document`, `DocumentChunk`, `MerchProduct`, `MerchOrder`, `DashboardLayout`, `SiteSettings`, `AuditLog`.
- JSON chyba `{ error: { code, message, details, requestId } }`.
- LF a konzistentní názvy souborů.
- Přílohy jen v `UPLOAD_DIR`, download přes autorizované API.
- Od Fáze 1 `npm test`. Tailwind config podle nainstalované verze.

ZAKÁZÁNO:

- Feature logika rozházená jen v `page.tsx`.
- Vertex AI.
- `// TODO` a prázdné stuby v odevzdání fáze.
- Dva soubory lišící se jen velikostí písmen.
- Ukládat přílohy do `public/`.
- Vynucovat `tailwind.config.*` pro Tailwind v4.

## Typické pasti

- Windows dovolí špatný case importu, RHEL build spadne.
- `DocumentChunk` musí mít právě jeden zdroj: dokument nebo článek.
- Mobilní klient čte `error.code`, ne českou větu.

## Ověření před dokončením

- [ ] Složky odpovídají `docs/01`
- [ ] Schema pokrývá povinné entity
- [ ] API chyby mají jednotný tvar
- [ ] Importy sedí na názvy souborů
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`
- [ ] Seed založí `ModuleConfig` pro všech 8 modulů a jeden `GLOBAL` layout
- [ ] Od Fáze 1 projde `npm test`

## Kdy se zastavit a zeptat uživatele

- Fáze v `docs/06` není hotová a uživatel chce skočit dál.
- Změna schématu maže produkční data.
- Nový modul není v `ModuleConfig` seznamu.
