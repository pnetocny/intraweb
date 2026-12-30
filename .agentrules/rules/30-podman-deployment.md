---
description: "RHEL rootless Podman, FQDN imagy, SELinux :Z, non-root UID 1001, LF a produkční nasazení."
globs: "Dockerfile, compose*.yaml, deploy/**/*, scripts/**/*"
alwaysApply: false
---

# Podman a RHEL

- Řiď se skillem `.agentrules/skills/podman-rhel-qa/SKILL.md`, `deploy/DEPLOYMENT_RHEL_PODMAN.md` a Fází 0/6 v `docs/06-build-plan.md`.
- **Cíl:** Red Hat Enterprise Linux (RHEL 8/9), rootless Podman, SELinux enforcing, TLS ukončené na reverzní proxy.
- **Non-root UID 1001:** Image běží jako non-root uživatel `intraweb` (`APP_UID=1001`, `APP_GID=1001`, protože `1000` je obsazeno uživatelem `node`).
- **FQDN názvy imagů:** V `Dockerfile`, `compose.yaml` a `deploy/compose.prod.yaml` používej plné FQDN (`docker.io/library/node:...`, `docker.io/pgvector/pgvector:pg16`, `docker.io/library/redis:7-alpine`), aby neinteraktivní Podman na RHEL (`short-name-mode="enforcing"`) nespadl.
- **SELinux mounty:** Zapisované bind mounty mají `:Z`, init SQL jen ke čtení `:ro,Z`.
- **LF konce řádků:** `Dockerfile`, `compose*.yaml`, `*.sh`, `*.yml`, `*.sql`, `*.prisma` a zdrojový kód mají vždy LF (`\n`). CRLF rozbije shebang a entrypoint.
- **Oddělení DEV a PROD:** Tajemství jen z env/Podman secrets, nikdy do image ani do Gitu. Produkce používá výhradně `AUTH_MODE=ADFS`, `NODE_ENV=production`, `RUN_MIGRATIONS=false`, `RUN_DB_SEED=false` (migrace přes stage `migrator`, produkční inicializace přes `prisma/seed.prod.ts`, nikdy `prisma/seed.ts`).
- **Konzistence `migrator` a `runner` stage:** Každý skript spouštěný v kontejneru (`prisma/seed.prod.ts`, `scripts/reindex-rag.ts`) musí mít ve své stage zkopírované všechny své importované `src/lib/*` moduly.
