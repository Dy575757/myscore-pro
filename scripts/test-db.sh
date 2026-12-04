#!/usr/bin/env bash
# Applies all migrations to a throwaway local Postgres DB and runs the SQL acceptance suite.
# Usage: scripts/test-db.sh   (needs a local Postgres superuser; PSQL overrides the psql command)
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${TEST_DB:-msp_test}"
PSQL="${PSQL:-psql}"
$PSQL -q -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
$PSQL -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/00_supabase_shim.sql >/dev/null
for f in supabase/migrations/*.sql; do $PSQL -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null; done
for f in supabase/seed/*.sql; do [ -e "$f" ] && $PSQL -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null; done
for f in supabase/tests/[1-9]*.sql; do
  echo "== $f"
  $PSQL -q -d "$DB" -f "$f" 2>&1 | sed -E 's/^psql:[^ ]+ (NOTICE|ERROR):  //'
done > "${TMPDIR:-/tmp}/msp-db-test.log" 2>&1 || true
cat "${TMPDIR:-/tmp}/msp-db-test.log"
expected=$(ls supabase/tests/[1-9]*.sql | wc -l)
passed=$(grep -c ALL_ACCEPTANCE_TESTS_PASSED "${TMPDIR:-/tmp}/msp-db-test.log" || true)
echo "SQL suites passed: $passed/$expected"
[ "$passed" -eq "$expected" ]
