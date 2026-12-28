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
| Přidělit `EditorPermission` | ano | — | — |
| Audit log, CSV ReadReceipt | ano | — | — |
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

Kategorie: `position`, `division`, `location`.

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
| T1 | USER | TEAM_LEADER | DID | ZLIN |
| T2 | USER | EMPLOYEE | EPA | OSTRAVA |
| T3 | USER | EMPLOYEE | DID | BRNO |
| T4 | EDITOR | TEAM_LEADER | GS | ZLIN |
| T5 | ADMIN | EMPLOYEE | GS | ZLIN |

### Testovací obsah a očekávání (čtenářský pohled, modul zapnutý, stav PUBLISHED)

| Obsah | Cílení | T1 TL DID Zlín | T2 Emp EPA Ostrava | T3 Emp DID Brno |
|---|---|---|---|---|
| C0 | (prázdné) | ALLOW | ALLOW | ALLOW |
| C1 | position=TEAM_LEADER | ALLOW | DENY | DENY |
| C2 | division=DID | ALLOW | DENY | ALLOW |
| C3 | location=ZLIN | ALLOW | DENY | DENY |
| C4 | division=DID AND location=ZLIN | ALLOW | DENY | DENY |
| C5 | division=DID OR EPA (stejná kategorie) | ALLOW | ALLOW | ALLOW |
| C6 | position=EMPLOYEE AND division=EPA | DENY | ALLOW | DENY |
| C7 | location=OSTRAVA AND BRNO | DENY | ALLOW | ALLOW |
| C8 | division=GS | DENY | DENY | DENY |

C4: T3 má DID, ale Brno ≠ Zlín → DENY (AND mezi kategoriemi).
C5: uvnitř `division` stačí jedna shoda.
C7: uvnitř `location` stačí OSTRAVA nebo BRNO.

T4 jako EDITOR bez `news.canPublish` nesmí publikovat, i když C1 vidí jako TEAM_LEADER.
T5 v chatu RAG dostane jen obsah, který by viděl jako čtenář dle svých skupin (GS / ZLIN / EMPLOYEE), plus nic z draftů.

## 4. Ochrana RAG

- Retrieval jen nad chunky, jejichž zdroj je PUBLISHED, modul zdroje zapnutý, a `canAccessContent(user, source.targetGroups) == ALLOW`.
- Filtr patří do SQL / metadata filtru **před** předáním kontextu modelu. Zákaz „načti top-k a pak odeber“.
- Prompt nesmí obsahovat chunky mimo filtr. Odpověď nesmí citovat skrytý obsah.
- Vypnutý `chatbot` → UI skryté, `/api/v1/chat` vrací 404 `MODULE_DISABLED`.
- Přílohy PDF/DOCX/XLSX/TXT dědí audience dokumentu.
- Dotaz i použité `chunkId` se logují bez embedding vektorů; osobní údaje v logu minimalizovat.

## 5. ReadReceipt

- Povinný článek (`isMandatory`) po publikaci: uživatel v audience musí potvrdit modal.
- Záznam `ReadReceipt` vzniká jen po explicitním potvrzení, jen pro `userId` z `getCurrentUser(req)`, a ukládá `articleVersion`.
- Nelze potvrdit za jiného, nelze přeskočit, nelze zapsat receipt na článek mimo audience.
- Po zvýšení `Article.version` se povinné potvrzení vyžaduje znovu.
- Správce (`ADMIN`) vidí přehled: kdo potvrdil / kdo ne, filtr podle skupin, CSV export. Export je `AuditLog`.
- CSV export `ReadReceipt` zůstává jen pro `ADMIN`. EDITOR export nemá.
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
