#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

if [[ "${ARCADE_TEST_DB_URL:-}" == *ijcnxubuwmfhtdnfiroz* ]]; then
  printf '%s\n' 'Use a staging or disposable database for regression tests.' >&2
  exit 2
fi

git diff --check
node --test tests/*.test.mjs
"${ARCADE_DENO_BIN:-deno}" check supabase/functions/verify-mtb/index.ts

if [[ -n "${ARCADE_TEST_DB_URL:-}" ]]; then
  for suite in tests/*.sql; do
    printf 'Database suite %s\n' "$suite"
    "${ARCADE_PSQL_BIN:-psql}" -X --dbname="$ARCADE_TEST_DB_URL" -v ON_ERROR_STOP=1 -f "$suite"
  done
fi

if [[ -n "${ARCADE_SMOKE_URL:-}" ]]; then
  node scripts/release/browser-smoke.mjs
fi
