# 03 — Informační architektura a taxonomie

Navigace má nejvýše **2 úrovně**. Třetí úroveň se řeší filtrem, záložkou na stránce nebo detailem, ne dalším patrem menu.

## 1. Tři vrstvy řízení viditelnosti

Tyto vrstvy se nesmí slévat do jednoho přepínače.

| Vrstva | Otázka | Kde žije | Účinek |
|---|---|---|---|
| 1. Modul | Je funkce v intranetu zapnutá? | `ModuleConfig` | Vypnutý modul zmizí z menu, vyhledávání i API |
| 2. ABAC matice | Smí tento člověk obsah vidět / akci provést? | role + `EditorPermission` + `ContentAudience` / `GroupDefinition` | Fail-closed, stejný filtr v RAG |
| 3. Kategorie / štítky | Jak obsah najdu a utřídím? | `Category`, `Tag` | Navigace a hledání, **ne** bezpečnostní hranice |

Kategorie ani štítek nikdy nenahrazují oprávnění. Článek v kategorii IT může být cílený jen na divizi DID.

## 2. Strom navigace

Zobrazené položky = zapnutý modul ∧ právo uživatele. Správa obsahu je druhá úroveň u příslušného modulu, nebo samostatná větev Nastavení aplikace pro `ADMIN`. Položky s podpoložkami se sbalují šipkou; stav se ukládá a aktivní větev se otevře.

```
Domů                          [dashboard]
Aktuality                     [news]        # filtr [Povinné] na /aktuality?povinne=1; /aktuality/povinne přesměruje
Stránky                       # klik na Stránky = /stranky; podpoložky = publikované stránky v audience → /stranky/[slug]
Dokumenty                     [documents]
  Knihovna
  Formuláře
Lidé                          [people]
  Adresář                       # /lide; výchozí pohled tabulka | karty z ModuleConfig.settings.directoryView
  Organizace
Docházka                      [attendance]
Kalendář                      [calendar]
Merch                         [merch]
  Katalog
  Moje objednávky
AI Chatbot                    [chatbot]     # plovoucí tlačítko; celá stránka /asistent
Hledat                        # Ctrl+K, není modul
Notifikace                    # zvonek, bublina nepřečtených
Profil
  Moje údaje
  Nastavení nástěnky          # /?nastenka=1
  Motiv
  Odhlásit
Přihlášení                    # /prihlaseni, mimo autentizovaný strom
Správa obsahu                 # EDITOR dle práv, ADMIN vše
  Aktuality
  Dokumenty
  Lidé
  Merch
  Docházka (sync)
  Kalendář (zdroje)
Nastavení aplikace            # jen ADMIN
  Moduly
  Uživatelé a skupiny
  Oprávnění editorů
  Vzhled
  Rychlé odkazy
  Integrace
  Audit
  Štítky (slučování jen ADMIN)
  Povinné čtení (globální přehled + CSV pro ADMIN; pro konkrétní článek i autor nebo EDITOR s `news.canManage`/`canViewReceipts`, interval připomenutí jen ADMIN)
```

Pravidla stromu:

- Max 2 úrovně v levém menu i v hamburgeru.
- Detail článku / dokumentu / produktu není položka menu.
- Vypnutý modul: žádný odkaz, žádný výsledek hledání, API 404 `MODULE_DISABLED`.
- Mobilní spodní lišta: 4 položky. Potvrzeno: `Domů`, `Aktuality`, `Lidé`, `Více`. Když modul chybí, posune se další zapnutý.
- `/asistent` je celostránkový AI chat pro mobil i desktop. Na mobilu nahrazuje plovoucí panel, pokud uživatel otevře chat na celou výšku. Vypnutý modul `chatbot` skryje `/asistent` i tlačítko.
- `/prihlaseni` je veřejná stránka. Po přihlášení přesměruje na Domů.

## 3. Počáteční kategorie

Jedna společná sada pro aktuality i dokumenty (filtr na stránce může omezit typ obsahu):

| slug | název |
|---|---|
| `hr` | HR |
| `it` | IT |
| `bozp` | BOZP |
| `finance` | Finance |
| `akce` | Akce |
| `metodika` | Metodika |
| `novinky` | Novinky |

`ADMIN` může kategorie později přidat. Smazání jen když na kategorii nevisí obsah, jinak deaktivace.

## 4. Štítky — normalizace

- Uživatel zadává zobrazovaný název (`Dovolená 2026`).
- `slug`: lowercase, bez diakritiky, mezery a podtržítka → `-`, jen `[a-z0-9-]`, bez zdvojených pomlček, trim.
  - `Dovolená 2026` → `dovolena-2026`
  - `BOZP / školení` → `bozp-skoleni`
- Před uložením detekce duplicit: stejný `slug` = existující štítek, nový se nezakládá.
- Slučování globálních štítků smí pouze `ADMIN`. Štítek je společný pro aktuality i dokumenty, proto editor jednoho modulu nesmí přemapovat vazby v jiném modulu. EDITOR smí štítek k obsahu přiřadit nebo odebrat, ne slučovat. Sloučení zapíše `AuditLog`.
- Max **5** štítků na článek i na dokument. UI i API odmítne 6. štítek (`VALIDATION_ERROR`).
- Štítky se navrhují našeptávačem z existujících, aby se duplicity netvořily ručně.

## 5. Widgety dashboardu

Widget se vykreslí jen když: modul widgetu je zapnutý ∧ uživatel má právo ∧ widget je v layoutu zapnutý ∧ (volitelně) audience widgetu sedí.

### Povinné (nelze z layoutu odstranit, jen přesunout)

| widgetKey | Zdroj | Podmínka |
|---|---|---|
| `mandatory-reads` | nepřečtené povinné články | modul `news` |
| `latest-news` | poslední aktuality v audience | modul `news` |
| `quick-links` | firemní `QuickLink` (GLOBAL) v audience + osobní odkazy uživatele; řádky ikona + název | modul `documents` |

### Volitelné

| widgetKey | Zdroj | Podmínka |
|---|---|---|
| `attendance-today` | Giriton, dnešní stav | modul `attendance` |
| `calendar-upcoming` | nejbližší události | modul `calendar` |
| `people-newcomers` | noví kolegové | modul `people` |
| `merch-credit` | zůstatek kreditů | modul `merch` |
| `chatbot-entry` | vstup do chatu | modul `chatbot` |

Výchozí `DashboardLayout` se `scope = GLOBAL` definuje pořadí. Uživatel smí přeskládat volitelné widgety (`scope = USER`). `ADMIN` mění globální výchozí layout.

## 6. Vyhledávání (Ctrl+K)

Hledá jen v zapnutých modulech a jen v obsahu, který `canAccessContent` pustí. Typy: článek, dokument, stránka, formulář, člověk, merch produkt, položka menu, štítek. Shoda názvu nebo slugu štítku vede na filtrovaný seznam `/aktuality?tag=` nebo `/dokumenty?tag=`. Prázdný dotaz: poslední a povinné. Žádný výsledek: český empty state.

## 7. URL konvence

- Veřejné portálové cesty česky, kebab-case, bez diakritiky: `/prihlaseni`, `/aktuality`, `/aktuality/[slug]`, `/dokumenty`, `/stranky/[slug]`, `/formulare/[slug]`, `/lide`, `/dochazka`, `/kalendar`, `/merch`, `/asistent`, `/sprava/...`, `/nastaveni/...`.
- API: `/api/v1/...` anglické resource názvy (`/api/v1/articles`, `/api/v1/documents/[id]/download`).
- Mobilní klient používá stejné `/api/v1`.

## 8. Statické stránky a formuláře (Fáze 3)

Potvrzeno: Fáze 3 zahrnuje samostatné statické stránky mimo aktuality a jednoduché formuláře uvnitř BlockNote.

- Statická stránka není aktualita, nemá povinné čtení a žije na `/stranky/[slug]`.
- Jednoduchý formulář je BlockNote obsah s poli text, checkbox a výběr. Odeslání ukládá `FormSubmission`.
- Formuláře patří k modulu `documents`. Statické stránky nemají vlastní `ModuleConfig`; vidí je přihlášený uživatel po `canAccessContent`.
- Globální CSV export `ReadReceipt` (`/api/v1/admin/read-receipts/export`) je jen pro `ADMIN`; per-článkový export (`/api/v1/mandatory-reads/[id]/export`, od `v0.4.0`) je dostupný i autorovi povinného článku a editorovi s `news.canManage` nebo `news.canViewReceipts` (vždy s auditem).
