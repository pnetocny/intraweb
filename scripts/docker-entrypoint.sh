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

exec "$@"
