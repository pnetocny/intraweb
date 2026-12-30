---
description: "UI pravidla intrawebu podle design systému, shadcn v4 nad @base-ui/react, světlého/tmavého motivu a skillu ui-design-system."
globs: "src/app/**/*.tsx, src/components/**/*.tsx, src/features/**/*.tsx"
alwaysApply: false
---

# UI a design systém

- Řiď se `docs/02-design-system.md` a skillem `.agentrules/skills/ui-design-system/SKILL.md`.
- **Tokeny místo hex barev:** Barvy ber výhradně ze sémantických CSS tokenů (`--brand-*`, `--surface`, `--surface-muted`, `--text-*`, `--border`, `--status-*`, `--badge-danger*`). Hardcoded hex, `rgb()`, `hsl()` a Tailwind paleta typu `bg-blue-600` jsou v komponentách zakázané.
- **shadcn v4 nad `@base-ui/react`:** Projekt používá `@base-ui/react` (styl `base-nova`), nikoli `@radix-ui/*`. Vždy používej prop `render={...}` a atributy Base UI (`data-open` / `data-closed`); prop `asChild` a importy `@radix-ui/*` jsou zakázané.
- **Typografie a motivy:** Rich text článků a stránek vykresluj přes `.intraweb-prose`. Každá komponenta i náhled musí splnit WCAG AA (4,5:1) ve světlém i tmavém motivu; pro logo používej `ThemeLogo` (ne natvrdo černý wordmark).
- **Layout:** Horní lišta 56 px, levé menu 240/64 px, mobil <768 px hamburger + spodní lišta, obsah max 1440 px, článek max 780 px.
- **Kvalita UI:** Primitiva z `src/components/ui/`, ikony Lucide, 100 % české texty s diakritikou (žádné surové `USER`/`EDITOR`/`ADMIN` ani anglické stavy), viditelný focus ring, kompletní empty / loading / error stavy.
- **Moduly a povinné čtení:** Vypnutý modul se v UI nevykresluje. Povinné čtení: modal s 10s pojistkou, poté „Připomenout později“ bez zápisu `ReadReceipt`; dokud není potvrzeno, zůstává horní banner.
