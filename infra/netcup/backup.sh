#!/bin/bash
# Daily database backup, also run before every deployment. Keeps the backups of 7 days.
set -euo pipefail

cd "${JAUSI_DIRECTORY:-/opt/jausi-netcup}"
umask 077
keep_minutes=$((7 * 24 * 60 - 60)) # one hour less, so the run of day 7 replaces the oldest one
min_free_kb=$((2 * 1024 * 1024))

mkdir -p backups
exec 8>backups/.lock
flock -w 300 8

free_kb=$(df --output=avail -k backups | tail -n 1)
if ((free_kb < min_free_kb)); then
    echo "Backup skipped: less than 2 GB free on the server" >&2
    exit 1
fi

partial=$(mktemp backups/.partial.XXXXXX)
trap 'rm -f -- "$partial"' EXIT
# Sessions stay out: after a restore everybody just signs in again.
docker compose exec -T postgres pg_dump -U jausi -Fc \
    --exclude-table-data='spring_session*' jausi > "$partial"
docker compose exec -T postgres pg_restore --list < "$partial" > /dev/null

file="backups/jausi-$(date -u +%Y%m%dT%H%M%SZ).dump"
mv "$partial" "$file"
# Only after a new backup succeeded, so repeated failures never remove the last good ones.
find backups -maxdepth 1 -name 'jausi-*.dump' -mmin "+$keep_minutes" -delete
echo "Backup written: $file ($(du -h "$file" | cut -f1))"
