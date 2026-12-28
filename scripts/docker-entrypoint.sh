#!/bin/sh
set -eu

UPLOAD_DIR="${UPLOAD_DIR:-/var/lib/intraweb/uploads}"

if [ ! -d "${UPLOAD_DIR}" ]; then
  mkdir -p "${UPLOAD_DIR}"
fi

if [ ! -w "${UPLOAD_DIR}" ]; then
  echo "UPLOAD_DIR není zapisovatelný: ${UPLOAD_DIR}" >&2
  exit 1
fi

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL není nastavená." >&2
  exit 1
fi

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  PRISMA_BIN="./node_modules/prisma/build/index.js"
  if [ ! -f "${PRISMA_BIN}" ]; then
    echo "Prisma CLI v image chybí. Migrace nelze spustit z tohoto kontejneru." >&2
    echo "V produkci použijte službu migrator nebo příkaz z deploy/DEPLOYMENT_RHEL_PODMAN.md." >&2
    exit 1
  fi

  echo "Spouštím prisma migrate deploy…"
  node "${PRISMA_BIN}" migrate deploy

  if [ "${RUN_DB_SEED:-false}" = "true" ]; then
    echo "Spouštím seed…"
    node "${PRISMA_BIN}" db seed
  fi
fi

exec "$@"
