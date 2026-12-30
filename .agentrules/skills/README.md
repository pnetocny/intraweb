# Projektové skilly intrawebu

Agent načítá skilly podle pole `description` v YAML frontmatteru (progresivní načítání). Specifikace se do skillů nekopírují — závazným zdrojem pravdy zůstává `docs/` a pravidla v `.agentrules/rules/`.

## Aktivní skilly (13)

| Skill | Kdy se spouští | Zdroj `docs/` |
|---|---|---|
| `ui-design-system` | UI, layout, tokeny, shadcn v4 nad `@base-ui/react`, `.intraweb-prose`, světlý/tmavý motiv, Vzhled | `docs/02-design-system.md` |
| `information-architecture-ux` | navigace, IA, dashboard, Ctrl+K, mobilní spodní lišta, české URL | `docs/03-ia-and-taxonomy.md` |
| `taxonomy-and-tagging` | kategorie, štítky, ASCII slug, duplicity, limit 5 štítků, slučování | `docs/03-ia-and-taxonomy.md` |
| `rbac-abac-security` | role, `EditorPermission`, ABAC skupiny, API práva, `ReadReceipt`, download mimo `public/`, CSV ochrana | `docs/04-rbac-abac-matrix.md` |
| `nextjs-prisma-architecture` | Next.js 16 Cache Components (`revalidatePath` bez `force-dynamic`), Prisma 7, struktura složek, API chyby, `ModuleConfig` | `docs/01-architecture.md`, `docs/06-build-plan.md` |
| `integrations-adapter` | ADFS, Giriton, Slack, Calendar (ICS/Google), SSRF, redakce secretů, `.env.example`, degradace | `docs/05-integrations-spec.md` |
| `rag-document-pipeline` | `@google/genai` (`vertexai: false`), chunky, embedding `mock`/`live`, ABAC pre-filter v RAG, extrakce PDF/DOCX/XLSX/TXT a BlockNote | `docs/01-architecture.md`, `docs/04-rbac-abac-matrix.md`, `docs/05-integrations-spec.md` |
| `podman-rhel-qa` | `Dockerfile`, `compose*.yaml`, RHEL rootless Podman, FQDN imagy, SELinux `:Z`, UID 1001, LF, produkční smoke | `docs/06-build-plan.md`, `deploy/DEPLOYMENT_RHEL_PODMAN.md` |
| `prisma-migrations-and-seed` | `prisma/schema.prisma`, SQL migrace, pgvector/ruční indexy, `seed.ts` (dev guard, `deletedAt`) vs. `seed.prod.ts` (`GroupDefinition`) | `docs/01-architecture.md`, `docs/04-rbac-abac-matrix.md` |
| `editorial-cms-forms` | BlockNote editor a sanitizace, `/api/v1/media`, hierarchie stránek (`parentId`/`sortOrder`/`isHub`), lifecycle stavů, koš/obnova, formuláře a workflow | `docs/01-architecture.md`, `docs/03-ia-and-taxonomy.md`, `docs/04-rbac-abac-matrix.md` |
| `merch-credits-and-exports` | merch katalog a varianty, kreditový ledger, `FOR UPDATE` transakce, mzdový souhlas, obrázky produktů a všechny CSV exporty | `docs/01-architecture.md`, `docs/04-rbac-abac-matrix.md` |
| `testing-and-regression-qa` | Vitest 5 testy v `tests/`, regresní pokrytí API/RBAC/ABAC/souběžnosti, `vitest.config.*`, izolace a úklid test DB | `docs/04-rbac-abac-matrix.md`, `docs/06-build-plan.md` |
| `diagnostics-and-audit` | read-only diagnostika kódu, driftu docs, bezpečnosti, RAG, DB, Podmanu a generování zpráv `docs/DIAGNOSTIKA-*.md` | `docs/01–06.md`, `docs/DIAGNOSTIKA-2026-12-30.md` |

## Plánované skilly (budoucí fáze)

- `content-migration-import` — plánovaný pro budoucí fázi hromadného importu a migrace existujícího firemního obsahu do produkčního intranetu (zatím nevytvářet).

Každý aktivní skill dodržuje jednotnou kostru: YAML frontmatter (`name` + `description`), Závazný zdroj pravdy, Postup, Tvrdé hranice (POVINNÉ / ZAKÁZÁNO), Typické pasti, Ověření před dokončením a Kdy se zastavit a zeptat uživatele.
