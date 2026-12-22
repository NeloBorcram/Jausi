#!/bin/bash
# Restores a backup. "test" checks it in a separate database, "live" replaces the live data.
set -euo pipefail

usage="Usage: jausi-restore test|live backups/jausi-<time>.dump"
mode=${1:-}
file=${2:-}
if [[ "$mode" != test && "$mode" != live ]] || [[ -z "$file" ]]; then
    echo "$usage" >&2
    exit 2
fi

cd "${JAUSI_DIRECTORY:-/opt/jausi-netcup}"
if [[ ! -s "$file" ]]; then
    echo "Backup not found: $file" >&2
    exit 1
fi

# Without /dev/null, docker would swallow the confirmation typed below.
query() {
    docker compose exec -T -e PGOPTIONS=--client-min-messages=warning postgres \
        psql -v ON_ERROR_STOP=1 -U jausi -d "$1" -qAtc "$2" < /dev/null
}
sql() { query postgres "$1"; }
counts() {
    query "$1" "select 'accounts ' || (select count(*) from account) || ', recipes ' || (select count(*) from recipe) || ', pantry items ' || (select count(*) from pantry_item)"
}

# Always into a fresh database first: a broken backup never touches the live data.
sql 'drop database if exists jausi_restore'
sql 'create database jausi_restore'
trap 'sql "drop database if exists jausi_restore" || true' EXIT
docker compose exec -T postgres pg_restore -U jausi -d jausi_restore --exit-on-error --single-transaction < "$file"
echo "Backup: $(counts jausi_restore)"
echo "Live:   $(counts jausi || echo 'not readable')"
if [[ "$mode" == test ]]; then
    echo "Backup is restorable. Live data unchanged."
    exit 0
fi

read -r -p "Replace the live data with this backup? Type 'restore': " answer || answer=
if [[ "$answer" != restore ]]; then
    echo "Cancelled, nothing changed."
    exit 1
fi

# The replaced database stays under another name until it is dropped by hand.
old="jausi_before_$(date -u +%Y%m%d%H%M%S)"
docker compose stop app
trap 'docker compose start app' EXIT
sql "alter database jausi rename to $old"
if ! sql 'alter database jausi_restore rename to jausi'; then
    sql "alter database $old rename to jausi"
    exit 1
fi
echo "Restored. The previous data is kept in database $old; drop it once everything is fine."
