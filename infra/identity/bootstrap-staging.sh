#!/bin/bash
# Run as root on the existing VPS, from a reviewed repository revision.
# Does not change the app profile, recreate Caddy or modify production releases.
set -euo pipefail
umask 077
src=$(cd "$(dirname "$0")" && pwd)
identity=/opt/jausi-staging-identity
prod=/opt/jausi-netcup
stage=/opt/jausi-staging
[[ $EUID == 0 ]] || { echo "Run as root" >&2; exit 1; }
exec 9>/run/lock/jausi-release.lock
flock -w 180 9
exec 8>"$prod/.deploy.lock"
flock -w 180 8
fail() { echo "$*" >&2; exit 1; }
[[ -f "$identity/.env" && ! -L "$identity/.env" ]] || fail "Create the private identity .env first"
[[ $(stat -c '%u:%a' "$identity/.env") == 0:600 ]] || fail "Identity .env must be root-owned and mode 0600"
[[ $(stat -c '%u:%a' "$identity") == 0:700 ]] || fail "Identity directory must be root-owned and mode 0700"
[[ -f "$stage/app.env" && -f "$prod/staging.caddy" ]] || fail "Existing staging required"
docker network inspect jausi-staging-edge >/dev/null
proxy() { (cd "$prod" && docker compose "$@"); }
stack() { (cd "$identity" && docker compose -p jausi-staging-identity --env-file .env -f compose.yml "$@"); }

# Compare the live bind-mounted file with the host file before touching it.
# Reject local customization instead of silently overwriting it.
candidate=$(mktemp)
original=$(mktemp)
previous=$(mktemp)
previous_google=$(mktemp)
trap 'rm -f "$candidate" "$original" "$previous" "$previous_google"' EXIT
cat "$src/../netcup/staging.caddy" "$src/auth-staging.caddy" > "$candidate"
# Accept both exact prior reviewed proxy versions; never arbitrary customizations.
sed 's| /realms/jausi/broker/after-first-broker-login /realms/jausi/broker/after-post-broker-login||' "$candidate" > "$previous_google"
sed 's| /realms/jausi/broker/google/login /realms/jausi/broker/google/endpoint||' "$previous_google" > "$previous"
cp "$prod/staging.caddy" "$original"
if ! cmp -s "$original" "$src/../netcup/staging.caddy" &&
   ! cmp -s "$original" "$previous" && ! cmp -s "$original" "$previous_google" && ! cmp -s "$original" "$candidate"; then
    fail "Unexpected staging proxy configuration; review manually"
fi
proxy exec -T caddy cat /etc/caddy/staging/staging.caddy | cmp -s "$original" - ||
    fail "Live Caddy bind mount differs from host file"
proxy exec -T caddy wget -q -T 5 -O /dev/null http://app:8080/actuator/health ||
    fail "Production is not healthy"
proxy exec -T caddy wget -q -T 5 -O /dev/null http://staging-app:8080/actuator/health ||
    fail "Staging is not healthy"

# Do not install on a resource-constrained server.
if ! docker ps --filter label=com.docker.compose.project=jausi-staging-identity \
        --filter label=com.docker.compose.service=staging-keycloak --format '{{.ID}}' | grep -q .; then
    available=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)
    ((available >= 1800 * 1024)) || fail "Less than 1.8 GiB available RAM"
fi
(( $(df --output=avail -k "$identity" | tail -1) >= 3 * 1024 * 1024 )) ||
    fail "Less than 3 GiB free disk"
# Copy only reviewed theme files; the mounted directory must be readable by Keycloak.
theme="$identity/themes/jausi"
[[ -f "$src/themes/jausi/login/theme.properties" ]] || fail "Missing reviewed login theme"
while IFS= read -r -d '' file; do
    relative=${file#"$src/themes/jausi/"}
    install -D -m 0644 "$file" "$theme/$relative"
done < <(find "$src/themes/jausi" -type f -print0)
install -D -m 0644 "$src/../../frontend/src/assets/moehrchen-tasche.webp" \
    "$theme/login/resources/img/moehrchen-tasche.webp"
find "$theme" -type d -exec chmod 0755 {} +
install -m 0644 "$src/compose.staging.yml" "$identity/compose.yml"
# Reuse the reviewed realm without a Google broker or Google credentials.
# https://www.keycloak.org/server/importExport
python3 - "$src/realm.json" "$identity/jausi-realm.json" <<'PY'
import json
import sys
from pathlib import Path

realm = json.loads(Path(sys.argv[1]).read_text())
realm.pop("identityProviders", None)
output = Path(sys.argv[2])
output.write_text(json.dumps(realm, indent=2) + "\n")
output.chmod(0o644)
PY
stack config --quiet
stack up -d --wait --wait-timeout 120 identity-db
# Theme resources are cached by Keycloak; restart only this staging service.
stack up -d --no-deps --force-recreate staging-keycloak
ready=0
for attempt in {1..60}; do
    if proxy exec -T caddy wget -q -T 5 -O /dev/null \
        --header='X-Forwarded-Proto: https' --header='X-Forwarded-Port: 443' \
        http://staging-keycloak:8080/realms/jausi/.well-known/openid-configuration; then
        ready=1
        break
    fi
    sleep 5
done
((ready == 1)) || fail "Keycloak not ready; proxy unchanged"

# Use the existing mounted file (not an atomic rename, which would leave the
# container looking at the old inode). Caddy validates before hot reload.
# https://caddyserver.com/docs/command-line#caddy-reload
if ! cmp -s "$original" "$candidate"; then
    # Keep a private recovery copy even if the script is interrupted.
    install -m 0600 "$original" "$identity/staging.caddy.before-identity"
    cat "$candidate" > "$prod/staging.caddy"
    if ! proxy exec -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile ||
       ! proxy exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile ||
       ! proxy exec -T caddy wget -q -T 5 -O /dev/null http://app:8080/actuator/health ||
       ! proxy exec -T caddy wget -q -T 5 -O /dev/null http://staging-app:8080/actuator/health; then
        cat "$original" > "$prod/staging.caddy"
        proxy exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile ||
            fail "Proxy rollback failed; inspect Caddy immediately"
        fail "Proxy update rolled back"
    fi
fi
echo "Identity staging started; verify public HTTPS and OIDC before enabling the app profile."
