#!/usr/bin/env bash
# Sobe um Postgres 16 local na porta 54322 com stubs do Supabase + schema do projeto.
# Uso: npm run local:db   (requer postgresql-16 instalado; rodar como usuário comum)
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}
PGDATA=dev/.pgdata
if [ ! -d "$PGDATA" ]; then
  "$PGBIN/initdb" -D "$PGDATA" -U postgres --auth=trust -E UTF8 >/dev/null
fi
"$PGBIN/pg_ctl" -D "$PGDATA" -o "-p 54322 -k /tmp" -l dev/.pgdata/server.log start || true
sleep 2
DB=postgresql://postgres@localhost:54322/postgres
psql "$DB" -tAc "select 1 from pg_roles where rolname='authenticated'" | grep -q 1 || psql "$DB" -q -v ON_ERROR_STOP=1 -f dev/supabase-stub.sql
psql "$DB" -q -v ON_ERROR_STOP=1 -f supabase/schema.sql 2>&1 | grep -v NOTICE || true
echo "Postgres pronto em $DB"
