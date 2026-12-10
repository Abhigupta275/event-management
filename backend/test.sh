#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -f .env ]]; then
  echo "Missing backend/.env. Copy .env.example to .env and run npm run db:setup." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source ./.env
set +a

if [[ "${TEST_DATABASE_URL:-}" != *event_management_test* ]]; then
  echo "TEST_DATABASE_URL must point at the event_management_test database." >&2
  exit 1
fi

export DATABASE_URL="$TEST_DATABASE_URL"
exec ./node_modules/.bin/tsx --test --test-concurrency=1 tests/*.test.ts
