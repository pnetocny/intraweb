# 05 — Specifikace integrací

Každá externí služba má adaptér v `src/lib/adapters/<název>/`. Aplikační kód volá jen rozhraní adaptéru, ne SDK napřímo z UI.
Tajné hodnoty patří do `.env` / `.env.local`, nikdy do Gitu. Šablona: `.env.example`.

Společné chování:

- Timeout, 1 retry u idempotentního čtení, žádný retry u zápisu bez idempotency key.
- Chyba integrace → `INTEGRATION_UNAVAILABLE` nebo degradovaný UI stav, ne pád celé stránky.
- Mock režim musí být deterministický (stejný vstup → stejný výstup) a bez sítě.

## 1. ADFS (OIDC) — NextAuth v5

### Rozhraní

```
interface AdfsAdapter {
  getAuthConfig(): NextAuthConfig
  mapProfile(oidcProfile): { email, name, adObjectId, groups: GroupClaim[] }
  syncGroups(userId, claims): Promise<void>
}
```

- `AUTH_MODE=ADFS`: Authorization Code + PKCE, issuer discovery.
- Claim skupin mapovat na `GroupDefinition` (`position` / `division` / `location`) podle konfigurovatelné tabulky v env nebo `SiteSettings`.
- Neznámá skupina se ignoruje a zaloguje; uživateli se nepřidá odhadnuté právo.
- `AUTH_MODE=DEV`: ADFS adaptér se nevolá. Přepínač testovacích identit T1–T5 z `docs/04`.

### `.env`

```
AUTH_MODE=DEV
AUTH_SECRET=
AUTH_URL=http://localhost:3000
ADFS_ISSUER=https://adfs.example.corp/adfs
ADFS_CLIENT_ID=
ADFS_CLIENT_SECRET=
ADFS_REDIRECT_URI=http://localhost:3000/api/auth/callback/adfs
ADFS_GROUPS_CLAIM=groups
ADFS_GROUP_MAP_JSON={"TEAM_LEADER":"position:TEAM_LEADER","DID":"division:DID","ZLIN_ZA_DVOREM":"location:ZLIN_ZA_DVOREM"}
```

## 2. Giriton REST API (Docházka)

### Rozhraní

```
interface GiritonAdapter {
  getTodayStatus(employeeExternalId): Promise<AttendanceToday>
  getMonthSummary(employeeExternalId, year, month): Promise<AttendanceMonth>
  listTeamToday(managerExternalId): Promise<AttendanceToday[]>  # jen TEAM_LEADER ve své divizi
}

type AttendanceToday = {
  employeeExternalId: string
  date: string            # YYYY-MM-DD, Europe/Prague
  status: "PRESENT" | "ABSENT" | "HOME_OFFICE" | "VACATION" | "SICK" | "UNKNOWN"
  arrivedAt: string | null
  leftAt: string | null
  source: "giriton" | "mock"
}
```

### Mock režim (výchozí ve vývoji)

`GIRITON_MODE=mock` vrací pevná data podle identity:

- T1: `PRESENT`, příchod `07:52`
- T2: `HOME_OFFICE`
- T3: `VACATION`
- T4: `PRESENT`, příchod `08:10`
- víkend: `ABSENT`

Žádné volání sítě. UI ukáže štítek „Ukázková data“.

`GIRITON_MODE=live` vyžaduje URL a token. Výpadek: widget i stránka ukážou poslední cache v Redis (TTL) a stav `INTEGRATION_UNAVAILABLE`.

### `.env`

```
GIRITON_MODE=mock
GIRITON_BASE_URL=https://giriton.example.corp/api
GIRITON_API_TOKEN=
GIRITON_TIMEOUT_MS=8000
GIRITON_CACHE_TTL_SEC=120
```

Přesné cesty Giriton REST se doplní ve Fázi 4 podle skutečné firemní instance; adaptér drží mapování, zbytek aplikace zná jen typy výše.

## 3. Slack webhooky

Události:

1. Publikace článku s `isMandatory = true` → `SLACK_WEBHOOK_MANDATORY_NEWS`
2. Nová merch objednávka ve stavu `CONFIRMED` → `SLACK_WEBHOOK_MERCH_ORDER`

### Rozhraní

```
interface SlackAdapter {
  notifyMandatoryNews(payload: { title, url, audienceSummary }): Promise<void>
  notifyMerchOrder(payload: { orderId, userDisplayName, itemSummary }): Promise<void>
}
```

- Tělo: krátký český text + odkaz do intrawebu. Žádné osobní údaje nad rámec zobrazovaného jména a shrnutí položek.
- `SLACK_MODE=mock`: zápis do logu, bez HTTP.
- Selhání webhooku nevrací zpět publikaci ani objednávku.

### `.env`

```
SLACK_MODE=mock
SLACK_WEBHOOK_MANDATORY_NEWS=
SLACK_WEBHOOK_MERCH_ORDER=
SLACK_TIMEOUT_MS=5000
```

## 4. Google Calendar / ICS

### Rozhraní

```
interface CalendarAdapter {
  listEvents(range: { from, to }, user): Promise<CalendarEvent[]>
}

type CalendarEvent = {
  id: string
  title: string
  startsAt: string
  endsAt: string
  allDay: boolean
  location: string | null
  source: "google" | "ics" | "mock"
}
```

- `CALENDAR_MODE=google`: service account nebo OAuth dle firemní politiky, jen čtení.
- `CALENDAR_MODE=ics`: stažení ICS URL, parsování, cache.
- `CALENDAR_MODE=mock`: 3 deterministické události v Europe/Prague.
- Události se filtrují: celofiremní kalendář ano; osobní kalendář jen vlastník. Cizí osobní kalendář se nevrací.

### `.env`

```
CALENDAR_MODE=mock
CALENDAR_GOOGLE_CALENDAR_ID=
CALENDAR_GOOGLE_CLIENT_EMAIL=
CALENDAR_GOOGLE_PRIVATE_KEY=
CALENDAR_ICS_URL=
CALENDAR_CACHE_TTL_SEC=300
```

Privátní klíč v env s `\n`, v Podman secret nebo souboru, ne v image.

## 5. Gemini Developer API (ne Vertex AI)

Knihovna: `@google/genai` s `vertexai: false` (Gemini Developer API). Starší `@google/generative-ai` je nahrazené. Embedding i chat. Vertex AI se nepoužívá.

### Rozhraní

```
interface GeminiAdapter {
  embed(texts: string[]): Promise<number[][]>
  chat(input: { system, messages, contextChunks }): Promise<{ text, usage }>
}
```

- Dimenze vektoru musí sedět s `GEMINI_EMBEDDING_DIMENSIONS` a sloupcem `DocumentChunk.embedding`.
- `GEMINI_MODE=mock`: embedding = deterministický pseudo-vektor ze SHA-256 textu; chat = odpověď „Mock: nenašel jsem produkční model“ + citace povolených chunků. Pro testy RAG filtru bez API klíče.
- `GEMINI_MODE=live`: vyžaduje `GEMINI_API_KEY`.
- Kontext: jen chunky po ABAC filtru (`docs/04`).
- Zakázáno: Vertex AI SDK, service account Vertex, endpointy `*-aiplatform.googleapis.com`.

### `.env`

```
GEMINI_MODE=mock
GEMINI_API_KEY=
GEMINI_CHAT_MODEL=gemini-3.8-flash
GEMINI_EMBEDDING_MODEL=gemini-embedding-2
GEMINI_EMBEDDING_DIMENSIONS=768
GEMINI_TIMEOUT_MS=20000
GEMINI_MAX_CONTEXT_CHUNKS=8
```

Názvy modelů jsou výchozí a mění se jen přes `.env`, ne hardcoded v kódu.

## 6. Redis, PostgreSQL, soubory

```
DATABASE_URL=postgresql://intraweb:intraweb@localhost:5432/intraweb
REDIS_URL=redis://localhost:6379
UPLOAD_DIR=./uploads
MAX_UPLOAD_MB=25
```

Produkce: hesla z Podman secrets, `UPLOAD_DIR` na volume s `:Z`.

## 7. Úplná šablona `.env.example`

Soubor `.env.example` vznikne ve Fázi 0 se všemi klíči z tohoto dokumentu plus:

```
NODE_ENV=development
APP_URL=http://localhost:3000
MODULE_SEED_ALL_ENABLED=true
```

Žádný skutečný secret v `.env.example`.
