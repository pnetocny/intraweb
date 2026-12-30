---
name: information-architecture-ux
description: "Hlídá informační architekturu, navigaci, dashboard a vyhledávání intrawebu. Použij při návrhu menu, URL, widgetů, Ctrl+K, mobilní spodní lišty a toku obrazovek. Nepoužívej pro vizuální tokeny, ABAC vyhodnocení ani integrační adaptéry."
---

# Informační architektura a UX

## Závazný zdroj pravdy

- `docs/03-ia-and-taxonomy.md`
- `docs/02-design-system.md` (chrome)
- `docs/01-architecture.md` (moduly)
- `.agentrules/rules/10-ui-design.md`

## Postup

1. Přečti strom navigace v `docs/03` a aktuální implementaci v `src/lib/navigation.ts`.
2. Odděl tři vrstvy: modul (`ModuleConfig`), ABAC, kategorie/štítky.
3. Položku menu ukaž jen když je modul zapnutý a uživatel má právo.
4. Dashboard: povinné widgety nelze odstranit, volitelné jdou přeskládat.
5. Ctrl+K hledá jen zapnuté moduly a obsah po audience filtru.
6. Mobilní spodní lišta: Domů, Aktuality, Lidé, Více. Vypnutý modul nahraď dalším.
7. URL drž podle české konvence v `docs/03`, včetně `/prihlaseni`, `/asistent`, `/stranky/[slug]` a `/formulare/[slug]`.

## Tvrdé hranice

POVINNÉ:

- Vypnutý modul zmizí z menu, hledání i API.
- Detail obsahu není položka menu.
- Správa obsahu a Nastavení aplikace jsou oddělené; Nastavení aplikace jen `ADMIN`.
- Prázdné hledání má český empty state.
- Nepřístupný rodič/rozcestník v hierarchii stránek nesmí uniknout do menu ani URL výpisu.

ZAKÁZÁNO:

- Kategorie jako bezpečnostní filtr.
- Zobrazit vypnutý modul „zašedle“ jako funkční odkaz.
- Anglické cesty v portálovém UI (`/news` místo `/aktuality`).
- Přidávat neohlášenou hloubku menu bez schválení odchylky od `docs/03`.

## Typické pasti

- Spodní lišta na mobilu musí zůstat použitelná i po vypnutí Aktualit nebo Lidí.
- Ctrl+K nesmí nabídnout položku vypnutého modulu ani obsah mimo audience.
- České URL (`/aktuality`) a anglické API (`/api/v1/articles`) se nesmí míchat v jedné vrstvě.
- Rekurzivní strom pod položkou `Stránky` (`v0.5.0`) může překročit limit 2 úrovní z `docs/03` — udržuj jej přehledný a konzistentní s dokumentací.

## Ověření před dokončením

- [ ] Strom navigace odpovídá `docs/03` a oprávněním rolí
- [ ] Vypnutí modulu skryje menu, hledání i spodní lištu
- [ ] Povinné widgety jsou na dashboardu
- [ ] Mobil má hamburger a 4 položky dole
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`
- [ ] `npm test`

## Kdy se zastavit a zeptat uživatele

- Požadavek přidává další úroveň menu nebo nový modul mimo `docs/01`.
- Uživatel chce změnit potvrzenou čtveřici spodní lišty Domů / Aktuality / Lidé / Více.
- IA změna by měnila závazný strom v `docs/03`.
