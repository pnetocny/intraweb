---
name: integrations-adapter
description: "Navrhuje a kontroluje adaptéry ADFS, Giriton, Slack, Calendar a env kontrakt. Použij při integracích, mock režimu, SSRF ochraně, sanitizaci chyb, .env.example a degradaci při výpadku služby. Nepoužívej pro Gemini RAG pipeline, UI tokeny ani RBAC tabulku."
---

# Integrační adaptéry

## Závazný zdroj pravdy

- `docs/05-integrations-spec.md`
- `docs/01-architecture.md`
- `docs/06-build-plan.md` (Fáze 4)
- `.agentrules/rules/20-security-permissions.md`

## Postup

1. Každou službu schovej za adaptér v `src/lib/adapters/<název>/`.
2. UI a feature volají jen typované rozhraní adaptéru, nikdy přímo externí HTTP/SDK.
3. Výchozí vývoj: `*_MODE=mock`, deterministická data, bez sítě.
4. Live režim bez secretu nebo při výpadku selže bezpečně (`503 INTEGRATION_UNAVAILABLE` nebo degradovaný stav), neshodí shell aplikace.
5. Timeout, retry (1× jen pro idempotentní GET, nikdy pro POST) a Redis cache (včetně odděleného stale klíče a deterministických časových oken) drž dle `docs/05`. Slack fail neruší publikaci ani objednávku.
6. Všechny outbound HTTP volání chraň proti SSRF (`src/lib/adapters/ssrf.ts`, `https://`, `redirect: "manual"`, streamované ověření `maxBytes`) a chyby rediguj přes `src/lib/adapters/sanitize.ts` (včetně všech webhook env klíčů).
7. Doplň všechny nové env klíče do `.env.example` bez skutečných tajemství.
8. ADFS mapování neznámé skupiny ignoruj a zaloguj (fail-closed); role se z ADFS nikdy neodvozuje.

## Tvrdé hranice

POVINNÉ:

- Rozhraní `AdfsAdapter`, `GiritonAdapter`, `SlackAdapter`, `CalendarAdapter`.
- Giriton mock deterministický pro T1–T5; blokace cizího `userId`/`employeeExternalId`.
- Neutrální Slack zpráva pro cílenou povinnou aktualitu (`SLACK_MANDATORY_NEWS_REVEAL_TARGETED_TITLE=false`).
- České UI stavy „Ukázková data“ / výpadek integrace a zápis do `IntegrationSyncState`.
- Časy kalendáře (ICS i Google) normalizuj v `Europe/Prague`.

ZAKÁZÁNO:

- Volat Giriton/Slack/Google SDK přímo z komponenty.
- Ukládat tokeny do Gitu nebo image, nebo logovat surové URL webhooků/klíčů.
- `AUTH_MODE=DEV` v produkčním compose.
- Tichý fallback live režimu na mock nebo odhadnutou AD skupinu.

## Typické pasti

- Redis klíč kalendáře s milisekundovým `Date.now()` vede k 0 % cache hit rate — zaokrouhluj časové okno.
- Stale fallback v `catch` nesmí číst tentýž již expirovaný cache klíč.
- ICS feed z Exchange může obsahovat Windows `TZID` (`Central Europe Standard Time`), `RRULE` a `STATUS:CANCELLED` — nesmí shodit parser.
- Každý nový secret/webhook env klíč musí být v `SECRET_ENV_KEYS` v `src/lib/adapters/sanitize.ts`.

## Ověření před dokončením

- [ ] Mock režimy fungují bez sítě deterministicky
- [ ] `.env.example` odpovídá všem `process.env.*` v adaptéru
- [ ] Nové tajné env klíče jsou v `src/lib/adapters/sanitize.ts`
- [ ] Výpadek adaptéru neshodí shell aplikace, Slack nezablokuje publikaci
- [ ] `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`

## Kdy se zastavit a zeptat uživatele

- Chybí skutečné URL, claim nebo mapování ADFS/Giriton pro live režim.
- Bootstrap prvního `ADMIN` v produkci vyžaduje rozhodnutí mezi ručním vložením vs. řízeným ADFS provisioningem.
- Slack má posílat další události mimo specifikované typy.
