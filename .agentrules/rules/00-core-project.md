---
description: "Základní pravidla intrawebu — stack, Next.js 16 Cache Components, Base UI, čeština, LF, case-sensitivity, docs, zákaz TODO a povinná verifikace."
globs: "**/*"
alwaysApply: true
---

# Intraweb — jádro projektu

- **Stack:** Next.js 16 App Router (`cacheComponents: true`, `output: "standalone"`), React 19, TypeScript `strict`, Tailwind CSS v4 (`@tailwindcss/turbopack`), `shadcn` v4 nad `@base-ui/react` (bez Radix `asChild`), Lucide, PostgreSQL 16 + `pgvector`, Prisma 7 (`@prisma/adapter-pg`, `prisma.config.ts`), Redis, NextAuth v5, BlockNote, `@google/genai` (`vertexai: false`). Vertex AI je zakázaný.
- **Next.js 16 Cache Components:** Nepoužívej `export const dynamic = "force-dynamic"`. Invalidaci po mutacích řeš přes `revalidatePath` (helpery v `src/lib/revalidate-portal.ts`).
- **UI a jazyk:** Veškeré UI, chybové hlášky, stavy a dokumentace jsou česky s diakritikou.
- **Prostředí Windows → RHEL rootless Podman:** Všechny textové soubory (kód, skripty, Dockerfile, YAML, Prisma, Markdown, JSON) mají UTF-8 a LF konce řádků (`\n`). Všechny importy musí sedět case-sensitive (`docs/01-architecture.md`).
- **Zdroje pravdy:** `docs/01-architecture.md` až `docs/06-build-plan.md`, `docs/DIAGNOSTIKA-2026-12-30.md`, pravidla v `.agentrules/rules/` a skilly v `.agentrules/skills/README.md`. Při rozporu platí `docs/` (pokud uživatel neschválí změnu specifikace).
- **Kvalita kódu:** Zákaz `// TODO`, `// FIXME`, `@ts-ignore`, `@ts-expect-error`, bezdůvodného `any`, placeholder funkcí a nedodělaných větví v odevzdávaném kódu.
- **Povinná verifikace po změně aplikace:** `npx tsc --noEmit`, `npm run lint`, `npm run build` a `npm test`.
- **Git disciplína:** Commit prováděj pouze na výslovnou žádost uživatele. Nikdy necommituj `.env`, lokální uploady ani tajemství.
