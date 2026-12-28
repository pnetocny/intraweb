# Nasazení intrawebu

Cíl: Red Hat Linux, rootless Podman, SELinux.

Podrobný produkční postup je v `deploy/DEPLOYMENT_RHEL_PODMAN.md`.

## Příprava

1. Zkopírujte `.env.example` na `.env` a doplňte tajemství mimo Git.
2. Produkce: `AUTH_MODE=ADFS`, `NODE_ENV=production`. `AUTH_MODE=DEV` v produkci nepoužívejte.
3. Nastavte `APP_UID`, `APP_GID`, `APP_PUBLISH_PORT`, `APP_HOSTNAME`, `UPLOAD_HOST_DIR` / `CONTAINER_UPLOAD_DIR` a `POSTGRES_DATA_DIR`. Výchozí UID/GID je `1001`; `1000` je v `node:22-bookworm-slim` obsazeno uživatelem `node`.
4. Zapisované bind mounty mají příznak `:Z`. V rootless Podmanu musí být bind mount zapisovatelný pro namapované UID kontejneru; pojmenované volume tuto kolizi práv řeší runtime.

## Build a start (vývoj / smoke)

```
podman compose --env-file .env -f compose.yaml up -d --build
```

Produkce:

```
podman compose --env-file .env -f deploy/compose.prod.yaml up -d --build
```

Přílohy patří výhradně do `UPLOAD_DIR`, nikdy do `public/`.
Migrace v produkci spouští služba `migrator`, ne Next.js standalone.
