# Brand podklady

Tato složka je jediný vstup pro vizuální identitu intrawebu.

## Aktuální stav

- **Logo (převzato):** `brand/logo_monet_black.png` (pro světlé pozadí) a `brand/logo_monet_white.png` (pro tmavé pozadí a PWA ikony). Obě varianty jsou monochromatický wordmark `MONET +` s průhledným pozadím, zkopírovaný do `public/icons/logo-monet-black.png` a `public/icons/logo-monet-white.png` a použitý jako základ pro `public/icons/icon-192.png` a `public/icons/icon-512.png`.
- **Fotografie:** složka obsahuje 57 ilustračních fotografií (`.jpg`).
- **Barevné podklady (stále chybí):** ve složce `brand/` dosud není `barvy.txt`, logomanuál (PDF) ani screenshot webu `monetplus.cz`. Proto barevné tokeny v `brand/tokens.css`, `src/app/globals.css` a `docs/02-design-system.md` zůstávají **dočasné neutrální korporátní tokeny** a nemění se naslepo.

## Co doplnit pro převzetí barev

Vložte alespoň jeden z těchto barevných podkladů:

1. **`barvy.txt`** — explicitní definice primární, sekundární a akcentní barvy (hex).
2. **Screenshot** současného webu nebo intranetu (např. `monetplus.cz`).
3. **Brand manuál** — PDF nebo obrázky s primární, sekundární a akcentní barvou, typografií a pravidly loga.
4. Volitelně: firemní písmo (licence musí umožňovat self-hosting v intranetu).

## Postup po doplnění barev

1. Odvoďte `--brand-primary`, `--brand-secondary` a `--brand-accent`.
2. Ověřte WCAG AA: běžný text **4.5:1**, velký text a UI prvky **3:1**.
3. Aktualizujte tokeny 1:1 v `brand/tokens.css`, `src/app/globals.css` a `docs/02-design-system.md`.
4. V dokumentaci výslovně uveďte, že barevné tokeny jsou **převzaté** z konkrétního podkladu (název souboru).
5. Zkontrolujte horní lištu, tlačítka, odkazy, stavy a `.intraweb-prose` vzorník v `/nastaveni/vzhled`.
