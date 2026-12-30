---
name: taxonomy-and-tagging
description: "Normalizuje kategorie a štítky intrawebu včetně slugu, duplicit a limitu. Použij při ukládání článku, dokumentu, našeptávači štítků, slučování duplicit, úpravách kategorií a seedu kategorií. Nepoužívej pro ABAC skupiny position/division/location ani pro UI layout."
---

# Taxonomie a štítky

## Závazný zdroj pravdy

- `docs/03-ia-and-taxonomy.md`
- `docs/01-architecture.md` (`Category`, `Tag`)
- `.agentrules/rules/00-core-project.md`

## Postup

1. Kategorie ber ze seedu: HR, IT, BOZP, Finance, Akce, Metodika, Novinky.
2. Štítek ulož jako zobrazovaný `name` + normalizovaný `slug`.
3. Slug: lowercase, bez diakritiky, `[a-z0-9-]`, trim, bez zdvojených pomlček (`src/lib/tags.ts`).
4. Před insertem najdi existující `slug`. Duplicitu znovu nezakládej.
5. Našeptávač (`TagPicker`) nabízí existující štítky.
6. Odmítni 6. štítek na položce (`VALIDATION_ERROR`).
7. Sloučení A → B a globální smazání/přejmenování štítku smí spustit jen `ADMIN`. Přemapuje vazby, smaže A, aktualizuje RAG index a zapíše `AuditLog`.
8. Po přejmenování nebo přesunu kategorie spusť revalidaci (`revalidateTagSurfaces`) a synchronizaci dotčených RAG chunků.

## Tvrdé hranice

POVINNÉ:

- Max 5 štítků na článek i dokument (v UI, API i hromadných akcích).
- Unikátní `Tag.slug`.
- Kategorie a štítky nejsou oprávnění.
- Slučování a mazání globálních štítků jen `ADMIN`.

ZAKÁZÁNO:

- Ukládat slug s diakritikou (`dovolená`).
- Zakládat `Dovolena` a `dovolena` jako dva štítky.
- Mazat kategorii, na které visí obsah, bez přesunu obsahu nebo deaktivace.
- Použít štítek místo `ContentAudience`.
- Nechat `EDITOR` sloučit nebo smazat globální štítek.

## Typické pasti

- České `ů/ú/ě` musí spadnout na ASCII slug (`skoleni`, ne `školení`).
- `BOZP / školení` → `bozp-skoleni`.
- Porovnání duplicit vždy přes slug, ne přes zobrazený název.
- Změna nebo přesun kategorie bez reindexace zanechá v `DocumentChunk` zastaralé názvy kategorií.

## Ověření před dokončením

- [ ] Seed obsahuje 7 počátečních kategorií
- [ ] `Dovolená 2026` → `dovolena-2026`
- [ ] Druhý stejný slug nevytvoří nový řádek
- [ ] 6. štítek API i UI odmítne
- [ ] `EDITOR` nemůže sloučit ani smazat globální štítek
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`
- [ ] `npm test`

## Kdy se zastavit a zeptat uživatele

- Uživatel chce jinou počáteční sadu kategorií než v `docs/03`.
- Sloučení štítků by zasáhlo produkční data bez zálohy.
- Nová taxonomie by se měla stát bezpečnostní hranicí (to docs zakazují).
