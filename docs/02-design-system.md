# 02 — Design systém

Závazný vizuál, layout a pravidla UI. České UI, diakritika povinná ve všech textech.

## 1. Původ tokenů

- **Loga (převzato):** `brand/logo_monet_black.png` (světlé pozadí) a `brand/logo_monet_white.png` (tmavé pozadí, PWA ikony), zkopírované do `public/icons/logo-monet-black.png` a `public/icons/logo-monet-white.png`. Výchozí název portálu: `Monet+ Intranet` (krátký název `Monet+`).
- **Barevné tokeny (dočasné):** ve složce `brand/` dosud chybí barevné podklady (`barvy.txt`, logomanuál nebo screenshot `monetplus.cz`); loga jsou monochromatická (`#000000` / `#ffffff`). Barevné tokeny níže proto zůstávají dočasné neutrální korporátní tokeny a nejsou převzaté naslepo. Kanonická kopie: `brand/tokens.css`, 1:1 v `src/app/globals.css`.

Požadavek: WCAG AA, běžný text **4.5:1**.

| Token | Hodnota | Kontrast (ověřeno) |
|---|---|---|
| `--brand-primary` | `#1B365D` | bílá na primary 12.12:1 |
| `--brand-secondary` | `#2F5280` | bílá na secondary 7.96:1 |
| `--brand-accent` | `#0F5C6B` | bílá na accent 7.60:1 |
| `--text-primary` na `--surface` | `#1A1F26` / `#FFFFFF` | 16.56:1 |
| `--text-muted` na `--surface` | `#5C6770` / `#FFFFFF` | 5.79:1 |
| `--text-muted` na `--surface-muted` | `#5C6770` / `#F4F6F8` | 5.34:1 |
| `--text-primary` na `--prose-highlight-primary` | `#1A1F26` / `#E8EEF6` | 14.13:1 |
| `--text-primary` na `--prose-highlight-accent` | `#1A1F26` / `#E6F3F5` | 14.55:1 |

Tmavý režim (`[data-theme="dark"]` / `.dark`), kontrast vůči `--surface` `#12161C`:

| Token | Hodnota | Kontrast (ověřeno) |
|---|---|---|
| `--text-primary` na `--surface` | `#F4F7FA` / `#12161C` | ≥ 15:1 |
| `--text-muted` na `--surface` | `#C5CED6` / `#12161C` | ≥ 10:1 |
| `--text-muted` na `--surface-muted` | `#C5CED6` / `#1B222C` | ≥ 9:1 |
| `--brand-primary` text na `--surface` | `#9EB6D9` / `#12161C` | ≥ 8:1 |
| `--brand-primary-foreground` na `--brand-primary` | `#0C1420` / `#9EB6D9` | ≥ 8:1 |
| `--text-primary` na `--prose-highlight-primary` | `#F4F7FA` / `#243044` | ≥ 10:1 |
| `--text-primary` na `--surface-muted` (bubliny `TagPicker`) | `#F4F7FA` / `#1B222C` | ≥ 14:1 |
| `--text-primary` na `--surface-raised` (lišta, drawer) | `#F4F7FA` / `#1A212B` | ≥ 15:1 |
| `--status-danger` na `--status-danger-bg` (chyba fronty) | `#FECACA` / `#7F1D1D` | ≥ 6:1 |
| `--status-warning` na `--status-warning-bg` (`Koncept`) | `#FDE68A` / `#78350F` | ≥ 7:1 |
| `--status-success` na `--status-success-bg` (`Publikováno`) | `#86EFAC` / `#14532D` | ≥ 6:1 |
| `--status-info` na `--status-info-bg` (`Archivováno`) | `#BFDBFE` / `#1E3A8A` | ≥ 7:1 |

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

  --prose-highlight-primary: #e8eef6;
  --prose-highlight-accent: #e6f3f5;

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
| H4 | 16/24 | 600 |
| Perex | 19/30 | 450 |
| Body | 16/24 | 400 |
| Body článku | 17/28 | 400 |
| Small | 14/20 | 400 |
| Caption | 12/16 | 500 |
| Tlačítko | 14/20 | 600 |

Článek: Body 17/28, max 780 px. Žádné ořezávání diakritiky (`overflow` + pevná výška bez `line-height`).

### 5.1 Globální typografická knihovna (`.intraweb-prose`)

Obsah článků, stránek, formulářů a povinného čtení používá jednotnou třídu `.intraweb-prose` v `src/app/globals.css`:

- **Nadpisy:** `H1` (28/36, 650), `H2` (22/30, 650), `H3` (18/26, 600), `H4` (16/24, 600, `--brand-primary`).
- **Odstavec a perex:** odstavec 17/28, perex `.intraweb-perex` (19/30, `--text-muted`, levá linka `--brand-accent`).
- **Seznamy:** `ul` (odrážky) a `ol` (číslovaný) s odsazením 1.5rem a podporou vnoření.
- **Citace (`blockquote`):** levá linka 4 px `--brand-primary`, pozadí `--surface-muted`.
- **Orámovaný zvýrazněný box (`callout`):** varianty `info` (`--status-info`), `warning` (`--status-warning`), `tip` (`--status-success`), `important` (`--brand-primary`), s volitelnou barvou rámečku z brand/status tokenů.
- **Tabulka:** obalená v `.intraweb-table-wrap` s horizontálním posuvem na mobilu, záhlaví `--surface-muted`, okraje `--border`.
- **Vodorovný oddělovač (`hr`), `code`/`pre`, `sup`/`sub`, odkazy (`a`), popisky obrázků (`figure`/`figcaption`).**
- **Sémantické barvy obsahu (allowlist, žádné libovolné hex kódy):**
  - Barva textu: `default`, `primary`, `secondary`, `accent`, `muted`, `info`, `success`, `warning`, `danger`.
  - Podbarvení textu: `default`, `primary`, `accent`, `muted`, `info`, `success`, `warning`, `danger`.
- **Obrázky v obsahu:** zarovnání `left` | `center` | `right` | `full`, velikost `small` (30 %) | `medium` (50 %) | `large` (75 %) | `full` (100 %). Na mobilu (`< 768px`) se obrázek vždy bezpečně složí na 100 % šířky.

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

Cesta: Nastavení aplikace → Vzhled (jen `ADMIN`). Kromě tokenů zde `ADMIN` nastaví výchozí motiv aplikace (`light` | `dark` | `system`).

- Náhled loga, favicon, názvu webu (`SiteSettings`).
- Editace tokenů `--brand-primary|secondary|accent` a kontrola kontrastu před uložením.
- Reset na hodnoty z `brand/tokens.css` / `globals.css`.
- Uložení do `SiteSettings.appearance` + `AuditLog`.
- Živý náhled horní lišty a tlačítka.

## 10. Povinný modal čtení

Modal s obsahem zprávy, bez Esc, bez kliknutí mimo a bez zavíracího křížku. Potvrzení: „Beru na vědomí / Potvrzuji přečtení“. Prvních 10 sekund nelze odložit (text „Odložit lze za X s“). Po 10 sekundách tlačítko „Připomenout později“ modal zavře a čtení nepotvrdí. Dokud zpráva není potvrzená, pod horní lištou zůstává banner „Přečíst a potvrdit“. Po uplynutí admin intervalu se modal znovu otevře.

## 10a. Světlý a tmavý motiv

Motiv se řídí atributem `data-theme` (`light` | `dark`) a třídou `.dark` na `<html>`. Tokeny tmavého režimu jsou v `brand/tokens.css` a `src/app/globals.css` pod `[data-theme="dark"]` / `.dark` a splňují WCAG AA 4.5:1. Výchozí motiv aplikace (`light` | `dark` | `system`) nastavuje `ADMIN` ve Vzhledu. Uživatel volí `Světlý` / `Tmavý` / `Podle výchozího` v menu pod avatarem a na `/profil`. Blokující skript a cookie zabrání probliknutí špatného motivu. Ve světlém motivu logo `logo-monet-black.png`, v tmavém `logo-monet-white.png`.

## 11. Pravidlo nulových hardcoded barev

V `src/app/**/*.tsx`, `src/components/**/*.tsx`, `src/features/**/*.tsx` je zakázáno `#RGB`, `#RRGGBB`, `rgb()`, `hsl()` a Tailwind paleta typu `bg-blue-600`. Povolené jsou sémantické tokeny a třídy na ně napojené.
