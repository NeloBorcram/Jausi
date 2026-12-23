#!/usr/bin/env bash
# Preparation only: stage root-owned files and validate Compose syntax.
# No container, network, proxy activation or app configuration changes.
set -euo pipefail
umask 077
src=$(cd "$(dirname "$0")" && pwd)
identity=/opt/jausi-production-identity
staging=/opt/jausi-staging-identity
fail() { echo "$*" >&2; exit 1; }
[[ $EUID == 0 && ${1:-} == --prepare-only && $# == 1 ]] || fail "Run as root with --prepare-only after review"
exec 9>/run/lock/jausi-release.lock
flock -n 9 || fail "Release lock is busy"
[[ -d $identity && ! -L $identity && $(stat -c '%u:%a' "$identity") == 0:700 ]] || fail "Create root-owned mode 0700 identity directory"
[[ -f $identity/.env && ! -L $identity/.env && $(stat -c '%u:%a' "$identity/.env") == 0:600 ]] || fail "Create root-owned mode 0600 identity .env"
[[ -f $staging/.env && ! -L $staging/.env && $(stat -c '%u:%a' "$staging/.env") == 0:600 ]] || fail "Expected existing separate staging configuration"
for item in compose.yml jausi-realm.json auth-production.caddy compose.production-proxy.yml themes; do
    [[ ! -e $identity/$item && ! -L $identity/$item ]] || fail "Existing preparation; refusing overwrite"
done
if docker volume inspect jausi-production-identity_identity-data >/dev/null 2>&1 ||
   [[ -n $(docker ps -aq --filter label=com.docker.compose.project=jausi-production-identity) ]]; then
    fail "Existing production Identity stack; refusing bootstrap"
fi
# Parse only this narrow, unquoted env format; no execution and no secret output.
python3 - "$identity/.env" "$staging/.env" <<'PY'
import re
import sys
from pathlib import Path

def read(path):
    out = {}
    for line in Path(path).read_text().splitlines():
        if line.startswith("#") or not line.strip():
            continue
        key, sep, value = line.partition("=")
        if not sep or key in out or not re.fullmatch(r"[A-Z_]+", key):
            raise SystemExit("Invalid private env format")
        out[key] = value
    return out

prod, stage = map(read, sys.argv[1:])
secrets = ("IDENTITY_DB_PASSWORD", "OIDC_CLIENT_SECRET",
           "KC_BOOTSTRAP_ADMIN_PASSWORD", "SMTP_PASSWORD")
for key in secrets:
    value = prod.get(key, "")
    if (not re.fullmatch(r"[A-Za-z0-9._-]{32,256}", value)
            or not stage.get(key) or value == stage[key]):
        raise SystemExit("Missing, invalid or reused secret: " + key)
if len({prod[k] for k in secrets}) != len(secrets):
    raise SystemExit("Production secrets must be mutually independent")
if (prod.get("KC_BOOTSTRAP_ADMIN_USERNAME") != "jausi-production-admin"
        or prod.get("SMTP_HOST") != "smtp-relay.brevo.com"
        or prod.get("SMTP_PORT") != "2525"
        or not re.fullmatch(r"[A-Za-z0-9._%+-]+@jausi\.at", prod.get("SMTP_FROM", ""))
        or not re.fullmatch(r"[A-Za-z0-9._%+-]+@smtp-brevo\.com", prod.get("SMTP_USER", ""))):
    raise SystemExit("Unexpected production bootstrap or SMTP configuration")
if set(prod) != set(secrets) | {"KC_BOOTSTRAP_ADMIN_USERNAME", "SMTP_HOST", "SMTP_PORT", "SMTP_FROM", "SMTP_USER"}:
    raise SystemExit("Unexpected production environment variables")
PY
work=$(mktemp -d "$identity/.prepare.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
install -m 0644 "$src/compose.production.yml" "$work/compose.yml"
install -m 0644 "$src/auth-production.caddy" "$work/auth-production.caddy"
install -m 0644 "$src/compose.production-proxy.yml" "$work/compose.production-proxy.yml"
# Realm import is only for a new identity database. Do not copy staging users or Google secrets.
# https://www.keycloak.org/server/importExport
python3 - "$src/realm.json" "$work/jausi-realm.json" <<'PY'
import json
import sys
from pathlib import Path
realm = json.loads(Path(sys.argv[1]).read_text())
realm.pop("identityProviders", None)
if realm.get("users"):
    raise SystemExit("Realm template unexpectedly contains users")
Path(sys.argv[2]).write_text(json.dumps(realm, indent=2) + "\n")
Path(sys.argv[2]).chmod(0o644)
PY
theme="$work/themes/jausi"
[[ -f "$src/themes/jausi/login/theme.properties" ]] || fail "Missing reviewed theme"
while IFS= read -r -d '' file; do
    relative=${file#"$src/themes/jausi/"}
    install -D -m 0644 "$file" "$theme/$relative"
done < <(find "$src/themes/jausi" -type f -print0)
install -D -m 0644 "$src/../../frontend/src/assets/moehrchen-tasche.webp" "$theme/login/resources/img/moehrchen-tasche.webp"
find "$work/themes" -type d -exec chmod 0755 {} +
# Explicit private env; do not allow process variables to override production secrets.
env -i PATH="$PATH" HOME=/root docker compose -p jausi-production-identity \
    --env-file "$identity/.env" -f "$work/compose.yml" config --quiet
for item in compose.yml jausi-realm.json auth-production.caddy compose.production-proxy.yml themes; do
    mv -T -- "$work/$item" "$identity/$item"
done
printf 'Production Identity files prepared only; app, Caddy and containers unchanged.\n'
available=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)
disk=$(df --output=avail -k "$identity" | tail -1)
if (( available < 1800 * 1024 || disk < 3 * 1024 * 1024 )); then
    echo "Capacity below proposed startup floor; upgrade or measure resources before approval"
else
    echo "Startup floor met at this instant; load and restore tests still required"
fi
