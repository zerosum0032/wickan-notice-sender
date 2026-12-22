#!/usr/bin/env bash
# 임시 PostgreSQL을 띄워 마이그레이션과 접근 정책을 검사하고 지운다. (PostgreSQL 15 이상 필요)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bin="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
tmp="$(mktemp -d)"
run() { if [ "$(id -u)" = 0 ]; then chown postgres "$tmp"; (cd "$tmp" && setpriv --reuid=postgres --regid=postgres --clear-groups "$@"); else "$@"; fi; }
trap 'run "$bin/pg_ctl" -D "$tmp/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
run "$bin/initdb" -D "$tmp/db" -U postgres -A trust -E UTF8 --no-sync >/dev/null
run "$bin/pg_ctl" -D "$tmp/db" -o "-c listen_addresses='' -k $tmp" -w start >/dev/null
q() { PGOPTIONS="${2:-}" psql -h "$tmp" -U postgres -v ON_ERROR_STOP=1 -q -X -f "$1"; }
q "$here/stub.sql"
for f in "$here"/../migrations/*.sql; do q "$f"; done
q "$here/rls.sql" 2>&1 | grep -E 'ok -|FAIL|ERROR' | sed -E 's/^.*(NOTICE|ERROR): +//'
[ "${PIPESTATUS[0]}" = 0 ]
echo "접근 정책 검사 통과"
