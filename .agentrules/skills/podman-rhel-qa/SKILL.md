---
name: podman-rhel-qa
description: "Připravuje a ověřuje běh intrawebu v rootless Podmanu na RHEL včetně FQDN imagů, SELinux :Z, LF, non-root UID 1001 a produkčního smoke testu. Použij při Dockerfile, compose*.yaml, deploy skriptech, volume, env mapování a nasazení. Nepoužívej pro návrh UI, taxonomii ani psaní React komponent."
---

# Podman RHEL QA

## Závazný zdroj pravdy

- `docs/06-build-plan.md` (Fáze 0 a 6)
- `docs/01-architecture.md` (prostředí)
- `docs/05-integrations-spec.md` (env)
- `deploy/DEPLOYMENT_RHEL_PODMAN.md`
- `.agentrules/rules/30-podman-deployment.md`, `.gitattributes`, `.editorconfig`

## Postup

1. `Dockerfile` piš multi-stage (`deps`, `builder`, `runner`, `migrator`), výsledný proces jako non-root `intraweb` (`APP_UID=1001`, `APP_GID=1001`).
2. Všechny základní a compose imagy uváděj jako plné FQDN (`docker.io/library/node:...`, `docker.io/pgvector/pgvector:pg16`, `docker.io/library/redis:7-alpine`).
3. Ověř, že stage `migrator` a `runner` obsahují všechny `src/lib/*` soubory importované ze `seed.prod.ts`, `prisma/seed.ts` a `scripts/reindex-rag.ts`.
4. `compose*.yaml`: PostgreSQL 16 + `pgvector`, Redis, persistentní upload volume mimo `public/`; na RHEL se SELinux přidej `:Z` na zapisované bind mounty a `:ro,Z` na `init.sql`.
5. Ověř LF (`\n`) u všech textových souborů a funkčnost `scripts/check-lf.sh` (bez POSIX pipe subshell ztráty exit kódu).
6. Produkce (`deploy/compose.prod.yaml`): `AUTH_MODE=ADFS`, `NODE_ENV=production`, `RUN_MIGRATIONS=false`, `RUN_DB_SEED=false`, `db`/`redis` bez publikovaných portů, `app` jen na `127.0.0.1`, TLS na reverzní proxy.
7. Ověř shodu klíčů `.env.example` vs. `process.env.*` v kódu (nikdy nevypisuj hodnoty `.env`).

## Tvrdé hranice

POVINNÉ:

- Rootless Podman, non-root `USER intraweb:intraweb` (UID/GID 1001).
- FQDN názvy imagů (`docker.io/...`).
- `CREATE EXTENSION IF NOT EXISTS vector` v `deploy/postgres/init.sql`.
- `.env` mimo Git a mimo image (`.dockerignore`).
- Po změně aplikace: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`.

ZAKÁZÁNO:

- Kontejner jako `root` bez výslovného důvodu.
- CRLF ve skriptech, `Dockerfile`, YAML a zdrojovém kódu.
- `AUTH_MODE=DEV` nebo automatický `prisma/seed.ts` v produkčním compose.
- Kopírovat `.env` do image nebo vypisovat tajné hodnoty do logů/výstupu.

## Typické pasti

- Krátké názvy imagů (`node:...`, `redis:7-alpine`) na RHEL Podman v režimu `short-name-mode="enforcing"` selžou.
- UID 1000 v `node:22-bookworm-slim` už patří uživateli `node` — vždy používej 1001.
- Chybějící `:Z` → `Permission denied` i při správném UID; `podman unshare chown 1001:1001` řeší vlastnictví bind mountu.
- `NODE_ENV=production` nad HTTP (`compose.yaml`) nesmí rozbít `__Secure-` session cookie.
- Chybějící `src/lib/*` kopie v `migrator`/`runner` shodí `seed.prod.ts` a `reindex-rag.ts`.

## Ověření před dokončením

- [ ] `Dockerfile` má non-root UID 1001 a FQDN `FROM`
- [ ] `compose.yaml` a `deploy/compose.prod.yaml` mají FQDN imagy, `:Z`/`:ro,Z` a healthchecky
- [ ] Všechny textové soubory mají LF a case-sensitive importy
- [ ] Produkční compose nemá `AUTH_MODE=DEV` ani automatický dev seed
- [ ] `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test`
- [ ] Pokud je Podman dostupný: build + start + `/api/v1/health`

## Kdy se zastavit a zeptat uživatele

- Není známé UID/GID nebo cesta persistentních volume na cílovém RHEL.
- SELinux politika na cílovém serveru zakazuje `:Z`.
- Produkční TLS, DNS, ADFS redirect URI nebo postup bootstrapu prvního `ADMIN` nejsou určené.
- Podman na stroji chybí a uživatel žádá ostrý deploy místo statické přípravy.
