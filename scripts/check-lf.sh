#!/bin/sh
set -eu

root="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
cr="$(printf '\r')"
status=0
checked=0
tmp_list="$(mktemp)"
trap 'rm -f "${tmp_list}"' EXIT INT TERM

grep_rc=0
LC_ALL=C grep -U -q "" /dev/null 2>/dev/null || grep_rc=$?
if [ "${grep_rc}" -eq 0 ] || [ "${grep_rc}" -eq 1 ]; then
  grep_opts="-U -l"
else
  grep_opts="-l"
fi

scan_args() {
  if [ "$#" -eq 0 ]; then
    return
  fi
  # shellcheck disable=SC2086
  if bad="$(LC_ALL=C grep ${grep_opts} "${cr}" "$@" 2>/dev/null)"; then
    printf '%s\n' "${bad}" >&2
    echo "CRLF nalezeno v souborech výše." >&2
    status=1
  fi
}

check_list_file() {
  set --
  while IFS= read -r file; do
    [ -n "${file}" ] || continue
    if [ ! -f "${file}" ]; then
      echo "Chybí soubor: ${file}" >&2
      status=1
      continue
    fi
    checked=$((checked + 1))
    set -- "$@" "${file}"
    if [ "$#" -ge 100 ]; then
      scan_args "$@"
      set --
    fi
  done < "${tmp_list}"
  scan_args "$@"
}

: > "${tmp_list}"

if [ "$#" -gt 0 ]; then
  for target in "$@"; do
    if [ -d "${target}" ]; then
      find "${target}" -type f | LC_ALL=C sort >> "${tmp_list}"
    else
      printf '%s\n' "${target}" >> "${tmp_list}"
    fi
  done
  check_list_file
  if [ "${status}" -eq 0 ]; then
    echo "LF OK (${checked} souborů)."
  fi
  exit "${status}"
fi

printf '%s\n' \
  "${root}/Dockerfile" \
  "${root}/compose.yaml" \
  "${root}/.env.example" >> "${tmp_list}"

find "${root}/scripts" -type f \( -name "*.sh" -o -name "*.mjs" -o -name "*.ts" \) | LC_ALL=C sort >> "${tmp_list}"

if [ -d "${root}/deploy" ]; then
  find "${root}/deploy" -type f \( -name "*.yaml" -o -name "*.yml" -o -name "*.md" -o -name "*.sql" -o -name "*.sh" \) | LC_ALL=C sort >> "${tmp_list}"
fi

if [ -d "${root}/prisma" ]; then
  find "${root}/prisma" -type f \( -name "*.prisma" -o -name "*.sql" -o -name "*.ts" \) | LC_ALL=C sort >> "${tmp_list}"
fi

if [ -d "${root}/src" ]; then
  find "${root}/src" -path "${root}/src/generated" -prune -o -type f \( -name "*.ts" -o -name "*.tsx" -o -name "*.css" -o -name "*.json" \) -print | LC_ALL=C sort >> "${tmp_list}"
fi

check_list_file

if [ "${status}" -eq 0 ]; then
  echo "LF OK (${checked} souborů)."
fi
exit "${status}"
