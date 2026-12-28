#!/bin/sh
set -eu

root="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
status=0

check_file() {
  file="$1"
  if [ ! -f "${file}" ]; then
    echo "Chybí soubor: ${file}" >&2
    status=1
    return
  fi
  if grep -q "$(printf '\r')" "${file}"; then
    echo "CRLF nalezeno: ${file}" >&2
    status=1
  else
    echo "LF OK: ${file}"
  fi
}

check_file "${root}/Dockerfile"
check_file "${root}/compose.yaml"

for file in "${root}"/scripts/*.sh; do
  check_file "${file}"
done

exit "${status}"
