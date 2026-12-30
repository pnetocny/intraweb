# Nasazení intrawebu na RHEL v rootless Podmanu

Cíl: Red Hat Enterprise Linux, rootless Podman, SELinux enforcing, TLS na reverzní proxy.

## Požadavky

- RHEL 8/9 s `podman`, `podman compose` nebo `podman-compose`.
- Uživatel bez root, linger (`loginctl enable-linger <user>`), pokud mají služby běžet bez přihlášení.
- PostgreSQL 16 s rozšířením `vector` (`docker.io/pgvector/pgvector:pg16`), Redis 7 (`docker.io/library/redis:7-alpine`), Node image `docker.io/library/node:22-bookworm-slim`.
- `AUTH_MODE=ADFS`, `NODE_ENV=production`. `AUTH_MODE=DEV` v produkci nepoužívejte.
- Tajemství jen v `.env` mimo Git nebo v Podman secrets.

## UID, subuid a bind mounty

Rootless Podman mapuje UID přes `/etc/subuid` a `/etc/subgid`. Kontejner běží jako `APP_UID`/`APP_GID` `1001` (`1000` patří uživateli `node`).

Pojmenované volume Podman spravuje sám. Bind mount (`./uploads`, `POSTGRES_DATA_DIR`) musí být zapisovatelný pro namapované UID.

Kontrola mapování:

```
podman unshare cat /proc/self/uid_map
podman unshare chown 1001:1001 ./uploads
```

Na SELinux přidejte k zapisovaným bind mountům `:Z`. Init SQL jen ke čtení: `:ro,Z`.

## Produkční compose

Soubor: `deploy/compose.prod.yaml`.

- `AUTH_MODE=ADFS` je zapečené v compose, nejde přepsat na DEV.
- Povinné proměnné používají `${VAR:?}`.
- `db` a `redis` nemají publikované porty, jen interní síť.
- `app` je vázané na `127.0.0.1:${APP_PUBLISH_PORT:-3000}:3000`.
- `/tmp` je `tmpfs`, kde je to vhodné.

Příklad:

```
podman compose --env-file .env -f deploy/compose.prod.yaml up -d --build
```

Heslo v `DATABASE_URL` se URL-kóduje (`@` → `%40`, `:` → `%3A`, `/` → `%2F`, `?` → `%3F`, `#` → `%23`, `[` → `%5B`, `]` → `%5D`). Compose skládá URL z `POSTGRES_*`; pokud heslo obsahuje tyto znaky, nastavte `DATABASE_URL` ručně se zakódovaným heslem.

## Migrace bez spoléhání na standalone Prisma CLI

`.next/standalone` samo o sobě Prisma CLI nepřibalí. Proto existuje stage `migrator` v `Dockerfile` a služba `migrator` v `deploy/compose.prod.yaml`.

Postup:

1. Sestavte image.
2. Spusťte `migrator` (`prisma migrate deploy`).
3. Teprve potom startujte `app` s `RUN_MIGRATIONS=false` a `RUN_DB_SEED=false`.

Ruční alternativa:

```
podman compose --env-file .env -f deploy/compose.prod.yaml run --rm migrator
```

Seed v produkci nespouštějte automaticky (`RUN_DB_SEED=false`). `prisma db seed` / `prisma/seed.ts` je jen pro DEV a testy: zakládá identity T1–T5, články C0–C8, mock kredity a ukázkový merch. Při `AUTH_MODE=ADFS` nebo při `NODE_ENV=production` (včetně `AUTH_MODE=DEV`) se vývojový seed odmítne.

Po migraci spusťte bezpečný produkční seed (jen `ModuleConfig`, `Category`, `GroupDefinition`, `SiteSettings` a výchozí `DashboardLayout`; při opakovaném běhu nepřepisuje adminem upravenou konfiguraci):

```
podman compose --env-file .env -f deploy/compose.prod.yaml run --rm migrator npx tsx prisma/seed.prod.ts
```

Nebo lokálně proti produkční `DATABASE_URL`: `npm run db:seed:prod`.

**Bootstrap prvního `ADMIN` účtu (ADFS fail-closed):** `completeAdfsLogin()` neexistující uživatele v tabulce `User` fail-closed zamítá (žádný auto-provisioning). Pro založení prvního správce nastavte před spuštěním produkčního seedu volitelnou proměnnou `BOOTSTRAP_ADMIN_EMAIL` (a případně `BOOTSTRAP_ADMIN_NAME`):

```
BOOTSTRAP_ADMIN_EMAIL=admin@firma.cz BOOTSTRAP_ADMIN_NAME="Jméno Správce" \
  podman compose --env-file .env -f deploy/compose.prod.yaml run --rm -e BOOTSTRAP_ADMIN_EMAIL -e BOOTSTRAP_ADMIN_NAME migrator npx tsx prisma/seed.prod.ts
```

Seed založí aktivního uživatele s `role = ADMIN` a `adObjectId = NULL`. Při prvním přihlášení přes ADFS s tímto e-mailem dojde k jednorázovému bezpečnému spárování `adObjectId`. Po bootstrapu lze proměnnou odebrat. Role se z ADFS skupin nikdy neodvozuje.

Po migraci zaindexujte RAG:

```
podman compose --env-file .env -f deploy/compose.prod.yaml exec app node ./node_modules/tsx/dist/cli.mjs scripts/reindex-rag.ts
```

Nebo `POST /api/v1/chatbot/reindex` jako ADMIN. Statické `Page` a `FormDefinition` nejsou součástí `DocumentChunk` a v této fázi se neindexují.

## Reverzní proxy

Aplikace poslouchá jen na localhostu. TLS ukončete na Nginx nebo Caddy.

Nginx:

```
server {
  listen 443 ssl http2;
  server_name intraweb.example.corp;
  ssl_certificate     /etc/pki/tls/certs/intraweb.crt;
  ssl_certificate_key /etc/pki/tls/private/intraweb.key;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
  }
}
```

Caddy:

```
intraweb.example.corp {
  reverse_proxy 127.0.0.1:3000
}
```

`AUTH_URL` a `APP_URL` musí být veřejná HTTPS adresa. Cookie v produkci používá `Secure`.

## Zálohy a obnova

```
podman compose --env-file .env -f deploy/compose.prod.yaml exec db pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" > backup.sql
tar -czf uploads-backup.tgz uploads
```

Obnova: zastavte `app`, obnovte `pg_dump` a `UPLOAD_DIR`, spusťte migrator, pak `app`.

## ADFS (OIDC)

- Authorization Code + PKCE, issuer discovery z `ADFS_ISSUER`.
- Redirect URI: `ADFS_REDIRECT_URI`.
- Identita se páruje podle `adObjectId` (claim `ADFS_OBJECT_ID_CLAIM`, výchozí `oid`).
- Fallback podle e-mailu jen když má účet v DB `adObjectId IS NULL`. Jinak by se sloučily dvě identity.
- Skupiny z `ADFS_GROUPS_CLAIM` mapujte přes `ADFS_GROUP_MAP_JSON` na `position` / `division` / `location`.
- Neznámá skupina se ignoruje (fail-closed). Role se z ADFS neodvozuje.

## Gemini live

1. V Google AI Studio zapněte Pay-as-you-go a vytvořte API klíč.
2. Nastavte `GEMINI_MODE=live`, `GEMINI_API_KEY`, `GEMINI_CHAT_MODEL`, `GEMINI_EMBEDDING_MODEL=gemini-embedding-2`, `GEMINI_EMBEDDING_DIMENSIONS=768`.
3. Vertex AI se nepoužívá.
4. Bez klíče live režim selže bezpečně a nespadne na mock.
5. Po změně embedding modelu spusťte reindexaci.

## Go-live checklist

- [ ] Vyměnit `brand/tokens.css` a logo podle firemního manuálu
- [ ] Právní / HR kontrola textu souhlasu se srážkou ze mzdy
- [ ] Ověřit živý Giriton, Kalendář, Slack, ADFS a přístup přes VPN
- [ ] `AUTH_MODE=ADFS`, žádný DEV přepínač
- [ ] TLS, správné forwarded hlavičky, `Secure` cookie
- [ ] `:Z` a práva `UPLOAD_DIR` pro UID 1001
- [ ] Migrace přes službu `migrator`
- [ ] Produkční seed `prisma/seed.prod.ts` (žádné T1–T5, C0–C8, mock kredity ani ukázkový merch)
- [ ] První ADMIN založen přes `BOOTSTRAP_ADMIN_EMAIL` v `prisma/seed.prod.ts` a spárován prvním ADFS přihlášením
- [ ] RAG reindexace publikovaného obsahu
- [ ] Záloha `pg_dump` + `UPLOAD_DIR`
- [ ] Vypnutý modul zmizí z menu, hledání i API
