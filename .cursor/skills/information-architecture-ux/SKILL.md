---
name: information-architecture-ux
description: "Hlídá informační architekturu, navigaci, dashboard a vyhledávání intrawebu. Použij při návrhu menu, URL, widgetů, Ctrl+K, mobilní spodní lišty a toku obrazovek. Nepoužívej pro vizuální tokeny, ABAC vyhodnocení ani integrační adaptéry."
---

# Informační architektura a UX

## Závazný zdroj pravdy

- `docs/03-ia-and-taxonomy.md`
- `docs/02-design-system.md` (chrome)
- `docs/01-architecture.md` (moduly)

## Postup

1. Přečti strom navigace v `docs/03`. Drž max 2 úrovně.
2. Odděl tři vrstvy: modul (`ModuleConfig`), ABAC, kategorie/štítky.
3. Položku menu ukaž jen když je modul zapnutý a uživatel má právo.
4. Dashboard: povinné widgety nelze odstranit, volitelné jdou přeskládat.
5. Ctrl+K hledá jen zapnuté moduly a obsah po audience filtru.
6. Mobilní spodní lišta: Domů, Aktuality, Lidé, Více. Vypnutý modul nahraď dalším.
7. URL drž podle konvence v `docs/03`, včetně `/prihlaseni`, `/asistent`, `/stranky/[slug]` a `/formulare/[slug]`.

## Tvrdé hranice

POVINNÉ:

- Vypnutý modul zmizí z menu, hledání i API.
- Detail obsahu není položka menu.
- Správa obsahu a Nastavení aplikace jsou oddělené; Nastavení aplikace jen ADMIN.
- Prázdné hledání má český empty state.

ZAKÁZÁNO:

- Třetí patro navigace.
- Kategorie jako bezpečnostní filtr.
- Zobrazit vypnutý modul „zašedle“ jako funkční odkaz.
- Anglické cesty v portálovém UI (`/news` místo `/aktuality`).

## Typické pasti

- Spodní lišta na mobilu musí zůstat použitelná i po vypnutí Aktualit nebo Lidí.
- Ctrl+K nesmí nabídnout položku vypnutého modulu ani obsah mimo audience.
- České URL (`/aktuality`) a anglické API (`/api/v1/articles`) se nesmí míchat v jedné vrstvě.

## Ověření před dokončením

- [ ] Strom odpovídá `docs/03`, max 2 úrovně
- [ ] Vypnutí modulu skryje menu i hledání
- [ ] Povinné widgety jsou na dashboardu
- [ ] Mobil má hamburger a 4 položky dole
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`

## Kdy se zastavit a zeptat uživatele

- Požadavek přidává třetí úroveň menu nebo nový modul mimo `docs/01`.
- Uživatel chce změnit potvrzenou čtveřici spodní lišty Domů / Aktuality / Lidé / Více.
- IA změna by měnila závazný strom v `docs/03`.
