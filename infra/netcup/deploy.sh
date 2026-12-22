#!/bin/bash
set -euo pipefail

cd /opt/jausi-netcup
umask 077
exec 9>.deploy.lock
flock -n 9

incoming=$(mktemp .app.jar.XXXXXX)
trap 'rm -f -- "$incoming"' EXIT
# Bound the disk usage of uploads. GitHub sends a JAR and no remote commands.
timeout 180 head -c 209715201 > "$incoming"
size=$(stat -c %s "$incoming")
if (( size == 0 || size > 209715200 )); then
    echo "Invalid artifact size" >&2
    exit 1
fi

# A migration cannot be undone: save the data first. Skipped only on the very first deployment.
if [[ -f app.jar ]]; then
    /usr/local/sbin/jausi-backup || { echo "Backup failed, deployment stopped" >&2; exit 1; }
fi

chmod 0644 "$incoming"
mv "$incoming" app.jar

if docker compose up -d postgres caddy && docker compose up -d --force-recreate app; then
    for attempt in {1..30}; do
        if docker compose exec -T caddy wget -q -T 3 -O /dev/null http://app:8080/actuator/health; then
            cp -p app.jar app.jar.last-good
            exit 0
        fi
        sleep 3
    done
fi

echo "Deployment failed. Check app logs and database migration status on the VPS." >&2
exit 1
