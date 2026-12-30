---
name: prisma-migrations-and-seed
description: "Řídí změny Prisma 7 schématu, SQL migrace, pgvector/ruční indexy a oddělení dev vs. produkčního seedu. Použij při úpravách prisma/schema.prisma, tvorbě migrací, indexování tabulek, úpravách prisma/seed.ts, prisma/seed.prod.ts a GroupDefinition katalogu. Nepoužívej pro UI komponenty, RAG promptování ani Podman reverse proxy."
---

# Prisma migrace a seed

## Závazný zdroj pravdy

- `docs/01-architecture.md` (datový model)
- `docs/04-rbac-abac-matrix.md` (`GroupDefinition` 3 divize / 9 lokací / 3 role)
- `docs/DIAGNOSTIKA-2026-12-30.md` (§4 Databáze, migrace a seed)
- `prisma/schema.prisma`, `prisma.config.ts`, `prisma/migrations/`
- `.agentrules/rules/00-core-project.md`, `.agentrules/rules/30-podman-deployment.md`

## Postup

1. Před každou změnou v `prisma/schema.prisma` zkontroluj soulad s posledními SQL migracemi (včetně indexů, `CHECK` omezení, částečných a výrazových unikátních indexů a `pgvector` indexu).
2. Pro každou změnu datového modelu vytvoř novou složku migrace v `prisma/migrations/` s LF konci řádků; nikdy neupravuj již nasazené historické migrace.
3. Ověř, že nově vygenerované `migration.sql` omylem neodstraní ruční SQL objekty (`DashboardLayout_*_uidx`, `DocumentChunk_*_uidx`, `MerchProductVariant_product_size_color_key`, `CHECK` omezení, pgvector HNSW/IVFFlat index).
4. Zkontroluj indexy na cizích klíčích a horkých sloupcích (`status`, `deletedAt`, `publishedAt`, `archivedAt`, `userId`, `articleId`) i vhodnost `onDelete` (`Restrict` na auditně/finančně citlivých tabulkách `MerchOrder`, `MerchCreditLedger`, `ReadReceipt`, `FormSubmission`).
5. Udržuj striktní oddělení `prisma/seed.ts` (pouze DEV/testy s guardem `assertDemoSeedAllowed`, respekt k `deletedAt` u všech soft-deletovatelných entit) a `prisma/seed.prod.ts` (bez testovacích účtů, bez destrukce adminem upravených `SiteSettings`, `DashboardLayout` a `Category`).
6. Při změně `GroupDefinition` aktualizuj `src/lib/group-catalog.ts` a `src/lib/group-remap.ts` (3 divize, 9 lokací, 3 pozice) a ověř, že je `Dockerfile` kopíruje do `migrator` stage.

## Tvrdé hranice

POVINNÉ:

- Prisma 7 s `@prisma/adapter-pg`, `prisma.config.ts` a vygenerovaným klientem v `src/generated/prisma` (gitignored).
- 100 % shoda indexů mezi `prisma/schema.prisma` a `prisma/migrations/`.
- `prisma/seed.prod.ts` musí být idempotentní a nesmí přepisovat existující produkční konfiguraci admina ani vytvářet testovací identity `T1`–`T5`.
- `prisma/seed.ts` nesmí běžet při `AUTH_MODE=ADFS` ani v produkčním režimu a nesmí obnovovat záznamy s `deletedAt != null`.
- `GroupDefinition` v `seed.prod.ts` musí odpovídat 3 divizím, 9 lokacím a 3 rolím z `docs/04`.

ZAKÁZÁNO:

- Spouštět `prisma migrate reset`, `db push --force-reset` nebo `prisma/seed.ts` proti produkční databázi.
- Mazat nebo přepisovat už aplikované migrace v `prisma/migrations/`.
- Přidávat nové `src/lib/*` importy do `seed.prod.ts` bez jejich přidání do `Dockerfile` (`migrator` stage).
- Commitovat `.env`, lokální DB dumpy nebo `src/generated/`.

## Typické pasti

- Prisma PSL neumí zapsat částečné unikátní indexy, výrazové indexy a `CHECK` omezení — `prisma migrate dev` je může chtít zrušit; vždy ručně zreviduj vygenerované SQL.
- `MerchOrder` a `MerchOrderItem` měly indexy přidané v SQL migracích bez protějšku v `schema.prisma` — drift by vedl k `DROP INDEX`.
- `seed.prod.ts` bez uživatele + ADFS bez auto-provisioningu způsobí chicken-and-egg deadlock prvního `ADMIN`.
- Re-seed v `seed.ts` bez kontroly `deletedAt` vytáhne smazané články, dokumenty, formuláře a merch z koše.

## Ověření před dokončením

- [ ] `prisma/schema.prisma` je v souladu se všemi migracemi a neztrácí ruční SQL indexy/CHECKy
- [ ] `seed.ts` má funkční dev guard a respektuje `deletedAt`; `seed.prod.ts` je idempotentní
- [ ] Všechny importy ze `seed.prod.ts` jsou dostupné v `Dockerfile` (`migrator`)
- [ ] LF konce řádků ve všech `.prisma`, `.sql` a `.ts` souborech
- [ ] `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test` (a na lokální DB `prisma migrate status`, pokud to uživatel povolil)

## Kdy se zastavit a zeptat uživatele

- Migrace vyžaduje `DROP COLUMN`, `DROP TABLE` nebo změnu dimenze `DocumentChunk.embedding` nad existujícími daty.
- Je třeba změnit `GroupDefinition` katalog mimo 3 divize / 9 lokací / 3 role v `docs/04`.
- Je třeba rozhodnout o způsobu bootstrapu prvního produkčního `ADMIN` účtu pro ADFS.
