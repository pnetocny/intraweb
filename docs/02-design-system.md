# 02 — Design systém

Závazný vizuál, layout a pravidla UI. České UI, diakritika povinná ve všech textech.

## 1. Původ tokenů

Složka `brand/` při založení projektu neexistovala a neobsahovala screenshot, logo ani brand manuál.

**Tokeny níže jsou dočasné neutrální korporátní tokeny.** Nejsou převzaté z monetplus.cz ani z jiného manuálu. Kanonická kopie pro výměnu: `brand/tokens.css`. Po doplnění brand podkladů se tokeny přepíší a v tomto dokumentu se stav změní na „převzaté“ s názvem zdrojového souboru.

Požadavek: WCAG AA, běžný text **4.5:1**.

| Token | Hodnota | Kontrast (ověřeno) |
|---|---|---|
| `--brand-primary` | `#1B365D` | bílá na primary 12.12:1 |
| `--brand-secondary` | `#2F5280` | bílá na secondary 7.96:1 |
| `--brand-accent` | `#0F5C6B` | bílá na accent 7.60:1 |
| `--text-primary` na `--surface` | `#1A1F26` / `#FFFFFF` | 16.56:1 |
| `--text-muted` na `--surface` | `#5C6770` / `#FFFFFF` | 5.79:1 |
| `--text-muted` na `--surface-muted` | `#5C6770` / `#F4F6F8` | 5.34:1 |

## 2. Sémantické CSS proměnné

Komponenty používají **výhradně** tyto proměnné (nebo Tailwind mapování na ně). Hardcoded hex v komponentách je zakázaný.

```css
:root {
  --brand-primary: #1b365d;
  --brand-primary-foreground: #ffffff;
  --brand-secondary: #2f5280;
  --brand-secondary-foreground: #ffffff;
  --brand-accent: #0f5c6b;
  --brand-accent-foreground: #ffffff;

  --surface: #ffffff;
  --surface-muted: #f4f6f8;
  --surface-raised: #ffffff;
  --text-primary: #1a1f26;
  --text-muted: #5c6770;
  --border: #d5dbe1;
  --focus-ring: #1b365d;

  --status-success: #166534;
  --status-success-bg: #ecfdf3;
  --status-warning: #854d0e;
  --status-warning-bg: #fffbeb;
  --status-danger: #991b1b;
  --status-danger-bg: #fef2f2;
  --status-info: #1e40af;
  --status-info-bg: #eff6ff;

  --topbar-height: 56px;
  --sidebar-width: 240px;
  --sidebar-width-collapsed: 64px;
  --bottombar-height: 56px;
  --content-max: 1440px;
  --article-max: 780px;
  --radius: 8px;
}
```

Stavy `--status-*` mají text na odpovídajícím `-bg` i na `--surface` nejméně 4.5:1.

## 3. Breakpointy

| Název | Šířka | Layout |
|---|---|---|
| mobil | `< 768px` | hamburger, skryté levé menu, spodní lišta 4 položek |
| tablet | `768px – 1023px` | levé menu sbalené 64 px, bez spodní lišty |
| desktop | `≥ 1024px` | levé menu 240 px, sbalitelné na 64 px |

Hlavní oblast: max **1440 px**, centrovaná. Tělo článku: max **780 px**.

## 4. ASCII wireframe

### Desktop (≥ 1024 px)

```
+------------------------------------------------------------------+
| LOGO          [ Ctrl+K Hledat... ]              (zvonek) (profil) |  56px
+--------+---------------------------------------------------------+
| Domů   |  Hlavní oblast (max 1440)                               |
| Aktua- |                                                         |
| lity   |   Nadpis stránky                                        |
| Dokum. |   +---------------------------+  +--------------------+ |
| Lidé   |   | obsah / tabulka / článek  |  | volitelný panel    | |
| ...    |   | článek max 780 px         |  |                    | |
|        |   +---------------------------+  +--------------------+ |
| 240px  |                                                         |
| sbalit |                                              ( AI )     |
+--------+---------------------------------------------------------+
```

### Tablet (768–1023 px)

```
+------------------------------------------------------+
| LOGO     [ Ctrl+K ]                    (zv) (profil) |  56px
+----+-------------------------------------------------+
| D  |  obsah                                          |
| A  |                                                 |
| Dk |                                                 |
| L  |                                          ( AI ) |
|64px|                                                 |
+----+-------------------------------------------------+
```

Ikony v úzkém menu, popisek v tooltipu.

### Mobil (< 768 px)

```
+----------------------------------+
| [=] LOGO     [hledat] (zv) (ja)  |  56px
+----------------------------------+
| obsah                            |
|                                  |
|                           ( AI ) |
+----------------------------------+
| Domů | Akt. | Lidé | Více        |  spodní lišta, 4 položky
+----------------------------------+
```

Hamburger otevře plné menu jako overlay. Položka „Více“ otevře zbývající zapnuté moduly.

## 5. Typografická škála (česká diakritika)

Písmo: `Source Sans 3`, fallback `Segoe UI`, `system-ui`, `sans-serif`. Musí korektně kreslit `ěščřžýáíéúůťďňó`.

| Role | Velikost / řádkování | Váha |
|---|---|---|
| Display | 32/40 | 650 |
| H1 | 28/36 | 650 |
| H2 | 22/30 | 650 |
| H3 | 18/26 | 600 |
| Body | 16/24 | 400 |
| Small | 14/20 | 400 |
| Caption | 12/16 | 500 |
| Tlačítko | 14/20 | 600 |

Článek: Body 17/28, max 780 px. Žádné ořezávání diakritiky (`overflow` + pevná výška bez `line-height`).

## 6. Layout chrome

- Horní lišta pevná, výška **56 px**: logo, vyhledávání (Ctrl+K / Cmd+K), notifikace, profil.
- Levé menu: **240 px**, sbalené **64 px**. Položky jen ze zapnutých modulů, na které má uživatel právo.
- Mobil: hamburger + spodní lišta se 4 položkami (výchozí: Domů, Aktuality, Lidé, Více — pokud je modul vypnutý, nahradí se dalším zapnutým).
- Plovoucí tlačítko AI chatbota vpravo dole (nad spodní lištou na mobilu). Skryté, když je modul `chatbot` vypnutý nebo uživatel nemá přístup.

## 7. shadcn/ui

- Používat primitiva z `src/components/ui`. Nevymýšlet paralelní Button/Input/Dialog.
- Varianty přes tokeny (`bg-[var(--brand-primary)]` nebo Tailwind theme napojené na CSS proměnné).
- Dialog, Sheet, Dropdown, Toast, Command (Ctrl+K) ze shadcn.
- Ikony jen Lucide, velikost 16/20/24, `aria-hidden` u dekorativních.
- Focus ring vždy viditelný (`--focus-ring`).

## 8. Tabulky, formuláře, stavy

**Tabulky:** záhlaví `--surface-muted`, řádky s `--border`, sticky header u dlouhých seznamů, řazení a stránkování, na mobilu karty nebo horizontální scroll. Prázdná tabulka = empty state, ne prázdné `<tbody>` bez textu.

**Formuláře:** label nad polem, nápověda `--text-muted`, chyba `--status-danger` + text (nejen barva), povinné pole označené slovem i hvězdičkou. Odeslání: disabled + loading.

**Prázdný stav:** ikona, český nadpis, jedna věta, primární akce pokud existuje.

**Loading:** skeleton v layoutu obsahu, ne celostránkový spinner kromě prvního bootu.

**Error:** česká zpráva, `requestId` u API chyb, akce Zkusit znovu. 403/404 bez úniku existence cizího obsahu, pokud to vyžaduje `docs/04`.

## 9. Admin záložka Vzhled

Cesta: Nastavení → Vzhled (jen `ADMIN`).

- Náhled loga, favicon, názvu webu (`SiteSettings`).
- Editace tokenů `--brand-primary|secondary|accent` a kontrola kontrastu před uložením.
- Reset na hodnoty z `brand/tokens.css` / `globals.css`.
- Uložení do `SiteSettings.appearance` + `AuditLog`.
- Živý náhled horní lišty a tlačítka.

## 10. Povinný modal čtení

Nepřeskočitelný: bez Esc, bez kliknutí mimo, bez zavíracího křížku. Jediné potvrzení: „Přečetl/a jsem a beru na vědomí“. Do té doby není dostupný zbytek portálu, pokud existuje nepřečtená povinná zpráva v audience uživatele.

## 11. Pravidlo nulových hardcoded barev

V `src/app/**/*.tsx`, `src/components/**/*.tsx`, `src/features/**/*.tsx` je zakázáno `#RGB`, `#RRGGBB`, `rgb()`, `hsl()` a Tailwind paleta typu `bg-blue-600`. Povolené jsou sémantické tokeny a třídy na ně napojené.
