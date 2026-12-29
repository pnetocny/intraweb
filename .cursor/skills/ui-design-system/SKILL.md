---
name: ui-design-system
description: "Navrhuje a kontroluje UI intrawebu podle design systému, tokenů, layoutu a shadcn/ui. Použij při tvorbě nebo úpravě stránek, komponent, layoutu, formulářů, tabulek, stavů a admin záložky Vzhled. Nepoužívej pro čisté API, Prisma schéma, Podman ani RAG retrieval."
---

# UI design systém

## Závazný zdroj pravdy

- `docs/02-design-system.md`
- `docs/03-ia-and-taxonomy.md` (chrome a navigace)
- `brand/tokens.css`, `brand/README.md`

## Postup

1. Přečti `docs/02-design-system.md` a ověř, zda jsou tokeny dočasné, nebo převzaté z `brand/`.
2. Sestav layout: horní lišta 56 px, menu 240/64 px, mobil <768 px, obsah max 1440 px, článek max 780 px.
3. Použij shadcn/ui a Lucide. Nevytvářej paralelní Button/Input/Dialog.
4. Barvy, radius a stavy ber jen z CSS proměnných.
5. Doplň empty, loading a error stav. Texty piš česky s diakritikou.
6. Ověř focus, klávesnici (Ctrl+K) a kontrast WCAG AA 4.5:1.
7. Spusť povinné příkazy z sekce Ověření.

## Tvrdé hranice

POVINNÉ:

- Sémantické tokeny `--brand-*`, `--surface`, `--surface-muted`, `--text-*`, `--border`, `--status-*`.
- Viditelný focus ring a textová chyba formuláře (nejen barva).
- Plovoucí AI tlačítko jen při zapnutém modulu `chatbot`.
- Povinné čtení: modal s 10s pojistkou, poté „Připomenout později“ bez ReadReceipt; stálý horní banner do potvrzení.

ZAKÁZÁNO:

- Hardcoded hex, `rgb()`, `hsl()`, `bg-blue-600` a podobná paleta v komponentách.
- Třetí úroveň levého menu.
- Anglické UI řetězce v portálu.
- Placeholder „Lorem ipsum“ a `// TODO`.

## Typické pasti

- Windows font fallback nesmí rozbít `ěščřžýáíé`.
- Na mobilu AI tlačítko nesmí překrýt spodní lištu.
- Dočasné tokeny se nesmí vydávat za brand monetplus.cz.

## Ověření před dokončením

- [ ] Layout sedí na 375 / 768 / 1280 px
- [ ] Žádná hardcoded barva v změněných TSX
- [ ] České texty s diakritikou
- [ ] Empty / loading / error existují
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`

## Kdy se zastavit a zeptat uživatele

- V `brand/` přibyl manuál nebo logo a tokeny by se měly změnit z dočasných na převzaté.
- Kontrast nové barvy nejde splnit bez změny identity.
- Chybí rozhodnutí o logu na tmavém pozadí.
- Uživatel chce jiný layout, než určuje `docs/02`.
