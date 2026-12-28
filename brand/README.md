# Brand podklady

Tato složka je jediný vstup pro vizuální identitu intrawebu.

## Aktuální stav

Složka `brand/` při založení projektu **neexistovala** a neobsahovala screenshot, logo ani brand manuál.

Proto jsou v `docs/02-design-system.md` definované **dočasné neutrální korporátní tokeny**. Nejde o převzaté barvy z webu ani z manuálu. Po doplnění podkladů se tokeny vymění v `src/app/globals.css` (proměnné `--brand-*` a navázané sémantické tokeny). Komponenty nesmí obsahovat hardcoded hex barvy.

## Co sem vložit

Vložte alespoň jeden z těchto podkladů (ideálně všechny dostupné):

1. **Logo** — SVG nebo PNG s průhledným pozadím (`logo.svg`, `logo-dark.svg`, `favicon`).
2. **Screenshot** současného webu nebo intranetu (např. `monetplus.cz` nebo interní portál).
3. **Brand manuál** — PDF nebo obrázky s primární, sekundární a akcentní barvou, typografií a pravidly loga.
4. Volitelně: firemní písmo (licence musí umožňovat self-hosting v intranetu).

Pojmenování souborů držte malými písmeny bez mezer, například:

```
brand/
  README.md
  logo.svg
  logo-dark.svg
  screenshot-home.png
  brand-manual.pdf
```

## Postup po doplnění

1. Odvoďte `--brand-primary`, `--brand-secondary` a `--brand-accent`.
2. Ověřte WCAG AA: běžný text **4.5:1**, velký text a UI prvky **3:1**.
3. Aktualizujte tokeny v `docs/02-design-system.md` a v `src/app/globals.css`.
4. V dokumentaci výslovně uveďte, že tokeny jsou **převzaté** z konkrétního podkladu (název souboru).
5. Zkontrolujte horní lištu, tlačítka, odkazy, stavy a tmavý text na světlém pozadí.

Dokud zde podklady nejsou, platí dočasné tokeny z design systému.
