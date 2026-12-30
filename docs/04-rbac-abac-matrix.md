# 04 — RBAC, ABAC a matice oprávnění

Vyhodnocení je **fail-closed**: chybějící session, neznámá role, vypnutý modul, neaktivní uživatel nebo chyba při načtení skupin = odepřít.

## 1. Role

| Role | Význam |
|---|---|
| `ADMIN` | Plná správa intrawebu včetně modulů, vzhledu, skupin, auditu a všech obsahových modulů |
| `EDITOR` | Obsah jen v modulech, kde má záznam `EditorPermission`. Bez záznamu = žádná editorská práva |
| `USER` | Čtení a samoobsluha v audience, bez správy cizího obsahu |

Jeden uživatel má právě jednu roli. Skupiny (`position`, `division`, `location`) roli nenahrazují.

## 2. Tabulka pravomocí

Legenda: A = ADMIN, E = EDITOR s příslušným `EditorPermission`, U = USER, — = zakázáno.

| Akce | A | E | U |
|---|---|---|---|
| Zapnout/vypnout modul, Vzhled, Integrace | ano | — | — |
| Správa uživatelů, rolí, skupin | ano | — | — |
| Úprava firemních údajů adresáře a nadřízeného | ano | — | — |
| Přidělit `EditorPermission` | ano | — | — |
| Audit log, globální CSV ReadReceipt | ano | — (per-článkový CSV dle `news.canViewReceipts`/`canManage` nebo autorství) | — |
| Číst publikovaný obsah ve své audience | ano | ano | ano |
| Číst draft / archiv | ano | `canView` daného modulu | — |
| Vytvořit obsah modulu | ano | `canCreate` | — |
| Upravit obsah modulu | ano | `canEdit` | — |
| Publikovat / nastavit povinné čtení | ano | `canPublish` | — |
| Smazat (soft) obsah modulu | ano | `canDelete` | — |
| Správa kategorií | ano | `canManage` | — |
| Slučování globálních štítků | ano | — | — |
| Potvrdit ReadReceipt za sebe | ano | ano | ano |
| Potvrdit ReadReceipt za jiného | — | — | — |
| Objednat merch za sebe | ano | ano | ano |
| Souhlas se srážkou ze mzdy za jiného | — | — | — |
| Správa skladu, kreditů, stavů objednávek | ano | `merch` + `canManage` | — |
| RAG dotaz nad povoleným publikovaným obsahem | ano | ano | ano |
| RAG nad drafty / cizí audience | — | — | — |
| DEV přepínač role | jen `AUTH_MODE=DEV` a ne produkce | stejné | stejné |

EDITOR bez řádku pro modul `news` nesmí spravovat aktuality, i když je sám v audience jako čtenář.

Granularita EDITOR (per modul): `canView`, `canCreate`, `canEdit`, `canPublish`, `canDelete`, `canManage`.

## 3. Cílení skupin — `canAccessContent`

Kategorie: `position`, `division`, `location`. UI zobrazuje sloupce v pořadí **Divize | Lokace | Role**.

Číselník `GroupDefinition`:

| Kategorie | Kód | Název |
|---|---|---|
| `division` | `EPA` | EPA |
| `division` | `DID` | DID |
| `division` | `GS` | G&S |
| `location` | `ZLIN_ZA_DVOREM` | Zlín, Za Dvorem |
| `location` | `ZLIN_ZAMECKA` | Zlín, Zámecká |
| `location` | `ZLIN_TIC` | Zlín, TIC |
| `location` | `PRAHA_FLOW` | Praha, Flow |
| `location` | `BRNO_FIMU` | Brno, FIMU |
| `location` | `OSTRAVA_SKELET` | Ostrava, Skelet |
| `location` | `OLOMOUC` | Olomouc |
| `location` | `PREROV` | Přerov |
| `location` | `VSETIN` | Vsetín |
| `position` | `TOP_MANAGEMENT` | TopManagement |
| `position` | `TEAM_LEADER` | TL |
| `position` | `EMPLOYEE` | Zaměstnanec |

Migrace starších kódů: `ZLIN` → `ZLIN_ZA_DVOREM`, `OSTRAVA` → `OSTRAVA_SKELET`, `BRNO` → `BRNO_FIMU`. Seed přemapuje `UserGroup` i `ContentAudience` a staré kódy odstraní. ADFS mapování v `ADFS_GROUP_MAP_JSON` musí používat nové kódy, například `ZLIN_ZA_DVOREM` → `location:ZLIN_ZA_DVOREM`.

Logika:

- Mezi kategoriemi platí **AND**.
- Uvnitř kategorie platí **OR**.
- Prázdná kategorie (žádný cílový štítek v této kategorii) = **všichni** v této ose.

`ADMIN` vidí publikovaný i nepublikovaný obsah při správě. V běžném čtenářském pohledu a v RAG se `ADMIN` řídí stejnou audience, pokud nejde o výslovný admin náhled se zápisem do auditu. Pro RAG platí vždy čtenářský filtr: žádné drafty a žádný obsah mimo audience, ani pro admina v chat odpovědi.

### Pseudokód

```
function canAccessContent(user, targetGroups):
  if user is missing or user.isActive is false:
    return DENY
  if module of content is disabled:
    return DENY
  if content is not PUBLISHED and caller is reader view:
    if user.role == ADMIN: ALLOW_ADMIN_PREVIEW
    if user.role == EDITOR and EditorPermission.canView for module: ALLOW_ADMIN_PREVIEW
    return DENY

  # targetGroups: list of GroupDefinition assigned to the content
  for category in [position, division, location]:
    targets = targetGroups where category
    if targets is empty:
      continue  # tato osa neomezuje
    userCodes = user.groups where category and isActive
    if intersection(userCodes, targets.codes) is empty:
      return DENY
  return ALLOW
```

Chybí-li uživateli skupina v ose, která **není** prázdná, výsledek je DENY.

### Testovací identity

| Identita | role | position | division | location |
|---|---|---|---|---|
| T1 | USER | TEAM_LEADER | DID | ZLIN_ZA_DVOREM |
| T2 | USER | EMPLOYEE | EPA | OSTRAVA_SKELET |
| T3 | USER | EMPLOYEE | DID | BRNO_FIMU |
| T4 | EDITOR | TEAM_LEADER | GS | ZLIN_ZAMECKA |
| T5 | ADMIN | EMPLOYEE | GS | ZLIN_TIC |

### Testovací obsah a očekávání (čtenářský pohled, modul zapnutý, stav PUBLISHED)

| Obsah | Cílení | T1 TL DID Zlín, Za Dvorem | T2 Emp EPA Ostrava, Skelet | T3 Emp DID Brno, FIMU |
|---|---|---|---|---|
| C0 | (prázdné) | ALLOW | ALLOW | ALLOW |
| C1 | position=TEAM_LEADER | ALLOW | DENY | DENY |
| C2 | division=DID | ALLOW | DENY | ALLOW |
| C3 | location=ZLIN_ZA_DVOREM | ALLOW | DENY | DENY |
| C4 | division=DID AND location=ZLIN_ZA_DVOREM | ALLOW | DENY | DENY |
| C5 | division=DID OR EPA (stejná kategorie) | ALLOW | ALLOW | ALLOW |
| C6 | position=EMPLOYEE AND division=EPA | DENY | ALLOW | DENY |
| C7 | location=OSTRAVA_SKELET AND BRNO_FIMU | DENY | ALLOW | ALLOW |
| C8 | division=GS | DENY | DENY | DENY |

C4: T3 má DID, ale Brno, FIMU ≠ Zlín, Za Dvorem → DENY (AND mezi kategoriemi).
C5: uvnitř `division` stačí jedna shoda.
C7: uvnitř `location` stačí OSTRAVA_SKELET nebo BRNO_FIMU.
Pracovní náplň cílená na `TEAM_LEADER` nebo `TOP_MANAGEMENT`: T1 ALLOW, T3 DENY.

T4 jako EDITOR bez `news.canPublish` nesmí publikovat, i když C1 vidí jako TEAM_LEADER.
T5 v chatu RAG dostane jen obsah, který by viděl jako čtenář dle svých skupin (GS / ZLIN_TIC / EMPLOYEE), plus nic z draftů.

## 4. Ochrana RAG

- Retrieval jen nad chunky, jejichž zdroj je PUBLISHED, modul zdroje zapnutý, a `canAccessContent(user, source.targetGroups) == ALLOW`.
- Filtr patří do SQL / metadata filtru **před** předáním kontextu modelu. Zákaz „načti top-k a pak odeber“.
- Prompt nesmí obsahovat chunky mimo filtr. Odpověď nesmí citovat skrytý obsah.
- Vypnutý `chatbot` → UI skryté, `/api/v1/chat` vrací 404 `MODULE_DISABLED`.
- Přílohy PDF/DOCX/XLSX/TXT dědí audience dokumentu.
- Dotaz i použité `chunkId` se logují bez embedding vektorů; osobní údaje v logu minimalizovat.

## 5. ReadReceipt

- Povinný článek (`isMandatory`) po publikaci: uživatel v audience dostane modal s obsahem a tlačítkem `Beru na vědomí / Potvrzuji přečtení`.
- Záznam `ReadReceipt` vzniká jen po explicitním potvrzení, jen pro `userId` z `getCurrentUser(req)`, a ukládá `articleVersion`.
- Nelze potvrdit za jiného a nelze zapsat receipt na článek mimo audience.
- Prvních 10 sekund nelze modal odložit (odpočet „Odložit lze za X s“). Po 10 sekundách je dostupné `Připomenout později`: modal se zavře a `ReadReceipt` se **nezapíše**.
- Dokud existuje jakákoli nepřečtená povinná zpráva, zobrazuje se pod horní lištou stálý banner s tlačítkem `Přečíst a potvrdit`.
- Interval opakovaného připomenutí (minuty) nastavuje jen `ADMIN` v Nastavení aplikace. Výchozí `60`, rozsah `0–1440`. `0` znamená neopakovat po odložení v rámci dne. Odložení se ukládá v `localStorage` pod klíčem `userId + articleId + articleVersion`.
- Po zvýšení `Article.version` se povinné potvrzení vyžaduje znovu.
- Správce (`ADMIN`) vidí přehled: kdo potvrdil / kdo ne, filtr podle skupin, CSV export. Export je `AuditLog`.
- Globální přehled a CSV export `ReadReceipt` (`/api/v1/admin/read-receipts/export`) je jen pro `ADMIN`. Od `v0.4.0` je per-článkový přehled a CSV export (`/api/v1/mandatory-reads/[id]/export`) dostupný také autorovi daného povinného článku a roli `EDITOR` s oprávněním `news.canManage` nebo `news.canViewReceipts` (vždy se zápisem do `AuditLog`).
- CSV buňky začínající `=`, `+`, `-` nebo `@` se escapují proti formula injection.

## 6. E-shop a srážka ze mzdy

- Platba: kredity + případný doplatek. Žádná platební brána.
- Pokud `cashTopUpCzk > 0`, objednávka bez `payrollDeductionConsent = true` se neuloží jako `CONFIRMED` (`VALIDATION_ERROR`).
- Souhlas dává jen přihlášený objednávající za sebe, s verzí textu souhlasu a časem.
- Souhlas nelze předvyplnit, nelze udělit hromadně, nelze udělit adminem za zaměstnance.
- Cílení `MerchProduct` používá stejné `canAccessContent`.
- Nová objednávka: Slack webhook dle `docs/05`. Selhání Slacku objednávku neruší, zapíše se chyba sync.

## 7. API a UI

- Každý handler `/api/v1/*` ověří uživatele přes `getCurrentUser(req)`, modul, roli/právo a audience.
- UI skrytí tlačítka není bezpečnostní kontrola.
- Přímé URL na cizí draft nebo cizí audience: 404 (nesdělovat existenci), kromě admin/editor náhledu.
- `GET /api/v1/documents/[id]/download` servíruje soubor z `UPLOAD_DIR` až po `canAccessContent`. Soubor mimo `public/` bez této kontroly nesmí jít ven.
- `AUTH_MODE=DEV` nesmí být zapnutý v produkčním compose.
