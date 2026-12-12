#!/usr/bin/env bash
# Runs migrations + RLS tests against a throwaway local Postgres DB. Usage: PGHOST=... PGPORT=... scripts/test-db.sh
set -euo pipefail
db=gcg_test_$$
psql -U postgres -qc "create database $db"
trap 'psql -U postgres -qc "drop database $db" >/dev/null' EXIT
psql -U postgres -d $db -q -v ON_ERROR_STOP=1 -f supabase/tests/shim.sql 2>/dev/null || psql -U postgres -d $db -q -v ON_ERROR_STOP=1 -f <(grep -v '^create role' supabase/tests/shim.sql)
for f in supabase/migrations/*.sql; do psql -U postgres -d $db -q -v ON_ERROR_STOP=1 -f "$f"; done
psql -U postgres -d $db -v ON_ERROR_STOP=1 -f supabase/tests/rls_test.sql 2>&1
