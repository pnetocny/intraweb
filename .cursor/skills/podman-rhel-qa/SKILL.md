---
name: podman-rhel-qa
description: "Připravuje a ověřuje běh intrawebu v rootless Podmanu na RHEL včetně SELinux, LF a non-root. Použij při Dockerfile, compose.yaml, deploy skriptech, volume a produkčním smoke testu. Nepoužívej pro návrh UI, taxonomii ani psaní React komponent."
---

# Podman RHEL QA

## Závazný zdroj pravdy

- `docs/06-build-plan.md` (Fáze 0 a 6)
- `docs/01-architecture.md` (prostředí)
- `docs/05-integrations-spec.md` (env)
- `.gitattributes`, `.editorconfig`

## Postup

1. Dockerfile piš multi-stage, výsledný proces jako non-root.
2. `compose.yaml`: app, PostgreSQL 16 + pgvector, Redis, upload volume.
3. Na RHEL se SELinux přidej `:Z` k bind mountům, které kontejner zapisuje.
4. Ověř LF u `Dockerfile`, `compose.yaml`, `*.sh`, `*.yml`.
5. Tajemství předávej env/secrets, ne ARG zapečeným do image.
6. Produkce: `AUTH_MODE=ADFS`, `NODE_ENV=production`, TLS na reverse proxy.
7. Smoke: health, DB migrace, Redis session, zápis uploadu.

## Tvrdé hranice

POVINNÉ:

- Rootless Podman, non-root USER v image.
- pgvector v DB image nebo init SQL `CREATE EXTENSION vector`.
- `.env` mimo Git.
- Po změně app: `npx tsc --noEmit`, `npm run lint`, `npm run build`.

ZAKÁZÁNO:

- Kontejner jako root bez výslovného důvodu.
- CRLF ve shebang skriptech.
- `AUTH_MODE=DEV` v produkci.
- Kopírovat `.env` do image.

## Typické pasti

- Windows checkout bez `.gitattributes` rozbije `entrypoint.sh` na RHEL (`$'\r'`).
- Chybějící `:Z` → Permission denied i při správném UID.
- Case-sensitive import, který na Windows prošel, v image spadne.
- Volume `uploads` musí být zapisovatelný pro non-root UID.

## Ověření před dokončením

- [ ] Dockerfile má non-root USER
- [ ] compose má Postgres, Redis, `:Z` kde je zápis
- [ ] Soubory mají LF
- [ ] Produkční env nemá DEV auth
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`
- [ ] Pokud je Podman dostupný: build + start + health

## Kdy se zastavit a zeptat uživatele

- Není známé UID/GID nebo cesta volume na cílovém RHEL.
- SELinux je enforcing a `:Z` je v politice zakázané.
- Produkční TLS, DNS nebo ADFS redirect URI nejsou určené.
- Podman na stroji chybí a uživatel chce ostrý deploy, ne jen kontrolu souborů.
