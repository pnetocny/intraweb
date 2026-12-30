# Intraweb — rozcestník pro AI agenta (VS Code + Antigravity)

Firemní intraweb (100 % české UI). Vývoj probíhá na Windows, produkční nasazení na RHEL 8/9 v rootless Podmanu.

## Zdroje pravdy a dokumentace

1. **Architektura a specifikace:**
   - `docs/01-architecture.md` — stack, datový model, API kontrakt, moduly
   - `docs/02-design-system.md` — design systém, tokeny, layout, přístupnost
   - `docs/03-ia-and-taxonomy.md` — informační architektura, navigace, kategorie a štítky
   - `docs/04-rbac-abac-matrix.md` — fail-closed RBAC/ABAC matice, `EditorPermission`, RAG, `ReadReceipt`, merch souhlas
   - `docs/05-integrations-spec.md` — adaptéry ADFS, Giriton, Slack, Kalendář, Gemini Developer API
   - `docs/06-build-plan.md` — implementační fáze a verifikační checklisty
2. **Aktuální technický audit:** `docs/DIAGNOSTIKA-2026-12-30.md`
3. **Pravidla projektu:** `.agentrules/rules/` (`00-core-project.md`, `10-ui-design.md`, `20-security-permissions.md`, `30-podman-deployment.md`)
4. **Projektové skilly (13 aktivních):** `.agentrules/skills/README.md` (automaticky registrovány pro Antigravity přes `.agents/skills.json`)

Při rozporu platí `docs/01–06.md` (pokud uživatel výslovně neschválí změnu specifikace).

## Nepřekročitelné zásady projektu

- **UI a komponenty (`@base-ui/react`):** Projekt používá `shadcn` v4 (`base-nova`) nad `@base-ui/react`. Používej prop `render={...}`; `asChild` a `@radix-ui/*` jsou zakázány. Rich text vykresluj v `.intraweb-prose`.
- **Žádné hardcoded hex barvy:** V komponentách používej výhradně sémantické CSS tokeny (`--brand-*`, `--surface*`, `--text-*`, `--border`, `--status-*`) s ověřeným kontrastem WCAG AA ve světlém i tmavém motivu (`ThemeLogo` pro logo).
- **Next.js 16 Cache Components:** `cacheComponents: true` bez `export const dynamic = "force-dynamic"`. Invalidaci po mutacích řeš přes `revalidatePath` (`src/lib/revalidate-portal.ts`).
- **Autentizace `AUTH_MODE=DEV` vs. `ADFS`:** Vývoj běží s `AUTH_MODE=DEV`; produkce výhradně s `AUTH_MODE=ADFS` (`NODE_ENV=production`, fail-closed). Nikdy neukládej tajemství ani `.env` do Gitu či image.
- **Soubory a bezpečnost:** `UPLOAD_DIR` musí ležet mimo `public/` (`isPathInsidePublicDir`). Download a média vždy přes autorizované API s ABAC (`canAccessContent`), magic-byte kontrolou, `X-Content-Type-Options: nosniff` a bez inline SVG XSS. Vypnutý modul v `ModuleConfig` zmizí z menu, hledání i API (`404`). CSV exporty výhradně přes `src/lib/csv.ts` (UTF-8 BOM, `;`, `Europe/Prague`, formula escaping).
- **AI / RAG (`vertexai: false`):** Používej výhradně `@google/genai` s explicitním `vertexai: false`. Vertex AI a `@google/generative-ai` jsou zakázány. ABAC pre-filter běží před předáním kontextu LLM (i pro `ADMIN`); `mock` a `live` embeddingy se nemíchají.
- **Databáze a seed:** `prisma/seed.ts` je pouze pro DEV/testy (s dev guardem a respektem k `deletedAt`). Produkční inicializaci provádí výhradně idempotentní `prisma/seed.prod.ts` (3 divize / 9 lokací / 3 role v `GroupDefinition`, bez testovacích účtů `T1`–`T5`).
- **RHEL rootless Podman:** UTF-8 a LF konce řádků (`\n`), case-sensitive importy, non-root `UID/GID 1001`, FQDN názvy imagů (`docker.io/...`), SELinux `:Z` / `:ro,Z`, migrace přes stage `migrator`.
- **Čistota kódu:** TypeScript `strict`, 100 % české UI s diakritikou, zákaz `// TODO`, `// FIXME`, `@ts-ignore`, `@ts-expect-error`, bezdůvodného `any` a placeholder funkcí.
- **Povinná verifikace po každé změně aplikace:** `npx tsc --noEmit`, `npm run lint`, `npm run build` a `npm test`. Commit prováděj pouze na výslovnou žádost uživatele.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
