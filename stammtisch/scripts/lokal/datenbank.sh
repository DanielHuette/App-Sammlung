#!/usr/bin/env bash
# Startet eine frische lokale Postgres-Instanz (Port 54322), spielt die Supabase-Nachbildung,
# alle Migrationen und die Test-Zugangscodes ein. Nur für lokale Prüfungen.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DATA="${LOKAL_PGDATA:-/tmp/stammtisch-pgdata}"
PORT="${LOKAL_PGPORT:-54322}"
BIN="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"
RUN_AS="${LOKAL_PGUSER:-postgres}"

as_pg() { if [ "$(id -u)" = "0" ]; then runuser -u "$RUN_AS" -- "$@"; else "$@"; fi; }

if [ -f "$DATA/postmaster.pid" ]; then as_pg "$BIN/pg_ctl" -D "$DATA" -m fast stop >/dev/null || true; fi
rm -rf "$DATA"
mkdir -p "$DATA"
[ "$(id -u)" = "0" ] && chown "$RUN_AS" "$DATA"
as_pg "$BIN/initdb" -D "$DATA" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null
as_pg "$BIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp -c listen_addresses=127.0.0.1" -l "$DATA/server.log" -w start >/dev/null

PSQL=(psql -h 127.0.0.1 -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -d postgres -c "create database stammtisch"
"${PSQL[@]}" -d stammtisch -f "$ROOT/scripts/lokal/bootstrap.sql"
for migration in "$ROOT"/supabase/migrations/*.sql; do
  "${PSQL[@]}" -d stammtisch -f "$migration"
done
"${PSQL[@]}" -d stammtisch -c "select private.configure_codes('MUENSTER26', 'MODERATOR-LOKAL-1', 'lokal-sicherung-0123456789abcdef0123456789')"
echo "Lokale Datenbank bereit: postgres://authenticator:lokal@127.0.0.1:$PORT/stammtisch"
