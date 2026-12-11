#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 1 || -z "${ARCADE_BACKUP_DB_URL:-}" ]]; then
  printf '%s\n' 'Set ARCADE_BACKUP_DB_URL and pass a new private backup directory.' >&2
  exit 2
fi

# Keep the encrypted storage and the platform-managed backup outside this script.
mkdir -- "$1"
cd -- "$1"
"${ARCADE_PG_DUMP_BIN:-pg_dump}" --dbname="$ARCADE_BACKUP_DB_URL" --format=custom --file=database.dump
"${ARCADE_PG_RESTORE_BIN:-pg_restore}" --list database.dump > archive.list
sha256sum database.dump archive.list > SHA256SUMS
sha256sum --check SHA256SUMS
