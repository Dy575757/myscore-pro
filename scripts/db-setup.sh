#!/usr/bin/env bash
# Creates a local database with all migrations and seeds. --demo also loads synthetic demo data.
# Usage: PSQL="sudo -u postgres psql" scripts/db-setup.sh [--demo]   (DB name: $DEV_DB, default msp_dev)
# Local Postgres only; Supabase projects apply migrations with the Supabase CLI.
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${DEV_DB:-msp_dev}"
PSQL="${PSQL:-psql}"
$PSQL -q -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB" >/dev/null
$PSQL -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/00_supabase_shim.sql >/dev/null
for f in supabase/migrations/*.sql supabase/seed/*.sql; do $PSQL -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null; done
if [ "${1:-}" = "--demo" ]; then
  $PSQL -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/demo/demo_seed.sql >/dev/null
  echo "Loaded demo data into $DB."
fi
echo "Database $DB ready."
