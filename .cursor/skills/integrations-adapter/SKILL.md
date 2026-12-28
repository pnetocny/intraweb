---
name: integrations-adapter
description: "Navrhuje a kontroluje adaptéry ADFS, Giriton, Slack, Calendar a env kontrakt. Použij při integracích, mock režimu, .env.example a degradaci při výpadku služby. Nepoužívej pro Gemini RAG pipeline, UI tokeny ani RBAC tabulku."
---

# Integrační adaptéry

## Závazný zdroj pravdy

- `docs/05-integrations-spec.md`
- `docs/01-architecture.md`
- `docs/06-build-plan.md` (Fáze 4)

## Postup

1. Každou službu schovej za adaptér v `src/lib/adapters/<název>/`.
2. UI a feature volají jen rozhraní z `docs/05`.
3. Výchozí vývoj: `*_MODE=mock`, deterministická data, bez sítě.
4. Live režim bez secretu selže bezpečně, neshodí layout.
5. Timeout a cache dle `docs/05`. Slack fail neruší publish ani objednávku.
6. Doplň klíče do `.env.example` bez skutečných tajemství.
7. ADFS mapování neznámé skupiny ignoruj a zaloguj (fail-closed).

## Tvrdé hranice

POVINNÉ:

- Rozhraní `AdfsAdapter`, `GiritonAdapter`, `SlackAdapter`, `CalendarAdapter`.
- Giriton mock pro T1–T4 dle `docs/05`.
- Slack jen pro povinnou zprávu a potvrzenou merch objednávku.
- České UI stavy „Ukázková data“ / výpadek integrace.

ZAKÁZÁNO:

- Volat Giriton/Slack/Google SDK přímo z komponenty.
- Ukládat tokeny do Gitu nebo image.
- `AUTH_MODE=DEV` v produkčním compose.
- Tichý fallback, který přidá uživateli odhadnutou skupinu.

## Typické pasti

- Giriton cesty live API se doplní až podle firemní instance; typy zůstávají.
- ICS/Google časy zobrazuj v `Europe/Prague`.
- Mock musí být stejný na Windows i v RHEL kontejneru.

## Ověření před dokončením

- [ ] Mock režimy fungují bez sítě
- [ ] `.env.example` obsahuje klíče z `docs/05`
- [ ] Výpadek adaptéru neshodí shell aplikace
- [ ] Slack mock nezablokuje publikaci
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`

## Kdy se zastavit a zeptat uživatele

- Chybí skutečné URL, claim nebo mapování ADFS/Giriton pro live režim.
- Google Calendar vyžaduje jiný typ účtu, než popisuje `docs/05`.
- Slack má posílat další události mimo dvě specifikované.
