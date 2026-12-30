---
name: diagnostics-and-audit
description: "Provádí read-only technickou, bezpečnostní a provozní diagnostiku repozitáře s důkazy ze souborů a tabulkou závažnosti. Použij při auditu driftu dokumentace, bezpečnostní kontrole API/Server Actions, RAG/DB/Podman prověrce a tvorbě zpráv docs/DIAGNOSTIKA-*.md. Nepoužívej pro běžnou implementaci funkcí nebo opravy kódu bez zadání."
---

# Read-only diagnostika a audit

## Závazný zdroj pravdy

- `docs/01-architecture.md` až `docs/06-build-plan.md`
- `docs/DIAGNOSTIKA-2026-12-30.md` (baseline předchozího auditu)
- `.agentrules/rules/*.md`
- Skutečný stav souborů v repozitáři (`src/`, `prisma/`, `tests/`, `deploy/`, `Dockerfile`, `compose*.yaml`, `.env.example`)

## Postup

1. Při read-only diagnostice **neměň žádný aplikační kód**, nespouštěj migrace/seed ani zápisy do DB a necommituj.
2. Nikdy nečti ani nevypisuj hodnoty ze souboru `.env` — porovnávej výhradně názvy klíčů z `.env.example` proti `process.env.*` v kódu a `compose*.yaml`.
3. Systematicky ověř všech 9 oblastí s přesnými cestami a čísly řádků:
   - drift `docs/01–06.md` vs. kód,
   - bezpečnostní hranice všech API rout (`src/app/api/**`), Server Actions, upload/download/media endpointů, CSV exportů, CSP/headers a možných úniků `DEV`/secretů,
   - RAG & AI pipeline (`@google/genai`, `vertexai: false`, `mock` vs. `live`, ABAC pre-filter, extrakce bloků a příloh) + externí adaptéry,
   - DB schéma vs. migrace, indexy, `onDelete`, `seed.ts` (dev guard, `deletedAt`) vs. `seed.prod.ts` (`GroupDefinition`),
   - technický dluh (`TODO`, `FIXME`, `any`, `@ts-ignore`, `dangerouslySetInnerHTML`, `force-dynamic`, největší soubory, duplicity, `vitest.config.*`),
   - UI/UX & Brand hygiena (hex barvy, `asChild`/Radix pozůstatky, tmavý motiv, anglické stavy, `brand/` a PWA ikony),
   - Windows → RHEL rootless Podman (byte-level LF vs. CRLF, case-sensitivity importů, UID 1001, FQDN imagy, `:Z`, healthchecky, env klíče),
   - testy a mezery v pokrytí,
   - Git hygiena, `.gitignore` a velikosti složek.
4. Každý nález klasifikuj do `KRITICKÉ / VYSOKÉ / STŘEDNÍ / NÍZKÉ`, podlož konkrétním souborem a řádky, a vše neověřitelné bez živé DB / live API / RHEL serveru výslovně označ jako **„Neověřeno staticky“**.
5. Zprávu ulož do `docs/DIAGNOSTIKA-YYYY-MM-DD.md` (UTF-8, LF) a na konci vypiš TOP nálezy a prioritizovaný plán oprav.

## Tvrdé hranice

POVINNÉ:

- 100 % důkazní disciplína — každé tvrzení ověř přímým čtením souborů nebo read-only příkazem.
- Výslovné označení „Neověřeno staticky“ všude, kde chybí běžící DB, live API nebo cílový server.
- Seskupení a tabulka nálezů podle `KRITICKÉ / VYSOKÉ / STŘEDNÍ / NÍZKÉ` s cestami a čísly řádků.
- Potvrzení `git status --short`, že aplikační soubory zůstaly nedotčené.

ZAKÁZÁNO:

- Číst nebo vypisovat hodnoty z `.env` či jiných tajemství.
- Měnit aplikační soubory, pouštět migrace/seed nebo zapisovat do DB během read-only auditu.
- Zahrnovat do statistik dluhu gitignored generovaný kód (`src/generated/`) bez jeho jasného oddělení.
- Hlásit „ověřeno“ u věcí, které byly pouze odhadnuty.

## Typické pasti

- Sken `src/` bez vyloučení `src/generated/` zahltí výsledky generovaným Prisma klientem.
- Kontrola LF jen přes `scripts/check-lf.sh` může dát falešné OK kvůli subshellu v `find | while` — ověřuj bajty (`0x0D 0x0A`) přímo.
- V `Dockerfile` se snadno přehlédne chybějící `COPY` transitivity importů pro `seed.prod.ts` a `reindex-rag.ts`.

## Ověření před dokončením

- [ ] Všechny nálezy mají konkrétní cestu k souboru, čísla řádků a závažnost
- [ ] Žádné hodnoty z `.env` nebyly čteny ani vypsány
- [ ] Položky vyžadující živou DB / API / RHEL jsou označeny „Neověřeno staticky“
- [ ] Zpráva je v UTF-8 s LF konci řádků
- [ ] `git status --short` potvrzuje 0 změn v aplikačním kódu

## Kdy se zastavit a zeptat uživatele

- Audit odhalí rozpor mezi `docs/` a implementací, kde není zřejmé, zda opravit kód nebo aktualizovat specifikaci.
- Uživatel chce přejít z read-only diagnostiky k opravám kódu nebo k spuštění testů proti živé DB.
