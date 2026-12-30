---
name: ui-design-system
description: "Navrhuje a kontroluje UI intrawebu podle design systému, tokenů, shadcn v4 nad @base-ui/react, typografie .intraweb-prose a světlého/tmavého motivu. Použij při tvorbě nebo úpravě stránek, komponent, layoutu, formulářů, tabulek, stavů a admin záložky Vzhled. Nepoužívej pro čisté API, Prisma schéma, Podman ani RAG retrieval."
---

# UI design systém

## Závazný zdroj pravdy

- `docs/02-design-system.md`
- `docs/03-ia-and-taxonomy.md` (chrome a navigace)
- `brand/tokens.css`, `brand/README.md`, `src/app/globals.css`
- `.agentrules/rules/10-ui-design.md`

## Postup

1. Přečti `docs/02-design-system.md` a ověř tokeny v `src/app/globals.css` a `brand/tokens.css`.
2. Sestav layout: horní lišta 56 px, menu 240/64 px, mobil <768 px hamburger + spodní lišta, obsah max 1440 px, článek max 780 px.
3. Používej primitiva z `src/components/ui/` (`shadcn` v4 nad `@base-ui/react`, styl `base-nova`) a ikony Lucide. Pro vlastní wrapper/odkaz použij prop `render={...}` (nikoli `asChild`). Nevytvářej paralelní Button/Input/Dialog.
4. Barvy, radius a stavy ber výhradně ze sémantických CSS proměnných (`--brand-*`, `--surface*`, `--text-*`, `--border`, `--status-*`, `--badge-danger*`).
5. Rich text (články, stránky, BlockNote výstup) renderuj v kontejneru `.intraweb-prose` s jednotnou typografií a callouty.
6. Ověř vzhled i kontrast (WCAG AA 4,5:1) ve **světlém i tmavém motivu** (logo přes `ThemeLogo`, žádné natvrdo `theme="light"` v komponentách, které mají respektovat aktivní motiv).
7. Doplň empty, loading a error stav. Všechny viditelné texty, role i stavy piš česky s diakritikou.
8. Spusť povinné příkazy ze sekce Ověření.

## Tvrdé hranice

POVINNÉ:

- Sémantické tokeny `--brand-*`, `--surface`, `--surface-muted`, `--text-*`, `--border`, `--status-*`, `--badge-danger*`.
- `@base-ui/react` API (`render={...}`, `data-open`/`data-closed`).
- Kontrast WCAG AA (4,5:1) ve světlém i tmavém motivu, viditelný focus ring a textová chyba formuláře (nejen barva).
- Rich text obsah v `.intraweb-prose`.
- Plovoucí AI tlačítko jen při zapnutém modulu `chatbot`.
- Povinné čtení: modal s 10s pojistkou, poté „Připomenout později“ bez zápisu `ReadReceipt`; stálý horní banner do potvrzení.

ZAKÁZÁNO:

- Hardcoded hex, `rgb()`, `hsl()`, `bg-blue-600` a podobná paleta v komponentách (výjimkou jsou výchozí fallback konstanty v `src/lib/appearance-tokens.ts` a `src/app/manifest.ts`).
- Prop `asChild` a importy `@radix-ui/*`.
- Anglické UI řetězce nebo surové technické enumy (`USER`, `EDITOR`, `ADMIN`, `LOCAL`, ISO UTC datumy) v portálu.
- Placeholder „Lorem ipsum“ a `// TODO`.

## Typické pasti

- Inline `style` s light-mode `--brand-primary` v tmavém motivu rozbije kontrast s `--brand-primary-foreground` (pozor v náhledu `/nastaveni/vzhled`).
- Přímé `<img>` s černým logem zmizí v tmavém režimu — vždy použij `ThemeLogo`.
- BlockNote editor nemá vestavěný `cs` slovník — bez vlastního českého `dictionary` uniká angličtina do slash menu a placeholderů.
- Windows font fallback nesmí rozbít `ěščřžýáíé`; na mobilu AI tlačítko nesmí překrýt spodní lištu.

## Ověření před dokončením

- [ ] Layout sedí na 375 / 768 / 1280 px ve světlém i tmavém motivu
- [ ] Žádná hardcoded barva, `asChild` ani `@radix-ui/*` ve změněných TSX
- [ ] Rich text používá `.intraweb-prose`, logo používá `ThemeLogo`
- [ ] České texty s diakritikou (bez surových enumů a anglických hlášek)
- [ ] Empty / loading / error stavy existují
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`
- [ ] `npm test`

## Kdy se zastavit a zeptat uživatele

- V `brand/` přibyl finální logomanuál a tokeny by se měly změnit z dočasných na oficiální.
- Kontrast nové barvy nejde splnit ve světlém nebo tmavém motivu bez změny palety.
- Uživatel chce jiný layout nebo odchylku od `docs/02-design-system.md`.
