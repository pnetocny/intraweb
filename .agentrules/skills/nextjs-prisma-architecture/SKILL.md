---
name: nextjs-prisma-architecture
description: "Drží architekturu Next.js 16 App Router (Cache Components), Prisma 7 a modulárních složek intrawebu. Použij při struktuře složek, API routách, feature modulech, revalidatePath, ModuleConfig a REST chybách. Nepoužívej pro vizuální detail, taxonomii štítků, samotné migrace/seed ani Podman hardening."
---

# Next.js 16 a Prisma architektura

## Závazný zdroj pravdy

- `docs/01-architecture.md`
- `docs/06-build-plan.md`
- `docs/04-rbac-abac-matrix.md` (kontroly v API)
- `.agentrules/rules/00-core-project.md`

## Postup

1. Drž modulární strukturu `src/app`, `src/features/*`, `src/lib/*`, `src/components/*`. Obchodní logika patří do `src/features/*` nebo `src/lib/*`, ne do `page.tsx`.
2. Route handler nech tenký: `requireUser(req)`, `requireModule(...)`, validace vstupu (Zod + `isUuid`), volání feature služby, jednotná odpověď přes `apiSuccess()` / `apiError()`.
3. Respektuj **Next.js 16 Cache Components** (`cacheComponents: true`, `partialPrefetching: true` v `next.config.ts`):
   - nepoužívej `export const dynamic = "force-dynamic"`,
   - pro okamžitou invalidaci po mutacích volej sdílené helpery `revalidatePath` v `src/lib/revalidate-portal.ts` (vždy obalené `try/catch`, aby nepadaly v unit/integračních testech mimo request).
4. Prisma 7 používá `prisma.config.ts`, driver adaptér `@prisma/adapter-pg` (`src/lib/db.ts`) a vygenerovaného klienta v `src/generated/prisma` (gitignored).
5. Importy piš přesně case-sensitive s `/`, bez duplicitních souborů lišících se velikostí písmen.
6. TypeScript `strict` bez `any`, `@ts-ignore` a `// TODO`.
7. Vypnutý modul vypni v menu, vyhledávání, dashboardu i všech API routách.

## Tvrdé hranice

POVINNÉ:

- Jednotná JSON chyba `{ error: { code, message, details, requestId } }` přes `src/lib/api-error.ts`.
- `cacheComponents: true` bez `dynamic = "force-dynamic"`; invalidace přes `revalidatePath`.
- LF konce řádků a case-sensitive importy (Windows → RHEL).
- Přílohy a média jen v `UPLOAD_DIR` mimo `public/`, download přes autorizované API.
- Po změně aplikace kompletní verifikace `tsc`, `lint`, `build`, `test`.

ZAKÁZÁNO:

- `export const dynamic = "force-dynamic"`.
- Feature logika rozházená přímo v `page.tsx` nebo v klient komponentách.
- Vertex AI.
- `// TODO`, `FIXME` a prázdné stuby v odevzdání.
- Vynucovat `tailwind.config.*` pro Tailwind v4 (`@tailwindcss/turbopack`).

## Typické pasti

- Windows dovolí špatný case importu, RHEL build spadne.
- `revalidatePath` vyhodí chybu mimo Next.js request kontext (v testech) — proto vždy přes `safeRevalidate` v `src/lib/revalidate-portal.ts`.
- Přímé volání `prisma.*` s nevalidním UUID řetězcem do `@db.Uuid` sloupce vyhodí HTTP 500 místo 404/422.
- Mobilní a webový klient čte `error.code`, ne český text chyby.

## Ověření před dokončením

- [ ] Složky a moduly odpovídají `docs/01` a `src/features/*`
- [ ] Žádné `force-dynamic`, mutace volají příslušnou `revalidate*` funkci
- [ ] API chyby mají jednotný tvar (`apiError`) a validují UUID
- [ ] Importy sedí case-sensitive na názvy souborů
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`
- [ ] `npm test`

## Kdy se zastavit a zeptat uživatele

- Nový modul není v `ModuleConfig` seznamu (`src/lib/module-keys.ts`).
- Změna vyžaduje změnu architektury Next.js (např. vypnutí `cacheComponents`) nebo novou externí závislost.
- Změna schématu má destruktivní dopad na produkční data (přejdi na skill `prisma-migrations-and-seed`).
