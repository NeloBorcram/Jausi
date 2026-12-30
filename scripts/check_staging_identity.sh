#!/bin/bash
# CI-only configuration check. All values below are disposable test placeholders.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -m unittest scripts/test_identity_backup.py scripts/test_staging_app_role.py
python3 -m py_compile infra/identity/grant-staging-app-role.py
python3 -m py_compile infra/identity/backup.py
export IDENTITY_DB_PASSWORD=ci-only-db
export KC_BOOTSTRAP_ADMIN_USERNAME=ci-admin
export KC_BOOTSTRAP_ADMIN_PASSWORD=ci-only-admin
export OIDC_CLIENT_SECRET=ci-only-client
export SMTP_HOST=smtp.example.invalid
export SMTP_FROM=staging@example.invalid
export SMTP_USER=ci-only-smtp
export SMTP_PASSWORD=ci-only-smtp-password
docker compose -f infra/identity/compose.staging.yml config --quiet
bash -n infra/identity/bootstrap-staging.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cat infra/netcup/staging.caddy infra/identity/auth-staging.caddy > "$tmp/staging.caddy"
hash=$(docker run --rm caddy:2-alpine caddy hash-password --plaintext ci-only-password)
docker run --rm \
    -e STAGING_HTTP_USER=ci-test -e "STAGING_HTTP_PASSWORD_HASH=$hash" \
    -v "$PWD/infra/netcup/Caddyfile:/etc/caddy/Caddyfile:ro" \
    -v "$tmp/staging.caddy:/etc/caddy/staging/staging.caddy:ro" \
    caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
# Verify the separate proposed OAuth edge template without installing it. The original
# staging template above and the production proxy checks below remain unchanged.
cat infra/netcup/staging-oauth.caddy infra/identity/auth-staging.caddy > "$tmp/staging-oauth.caddy"
docker run --rm \
    -e STAGING_HTTP_USER=ci-test -e "STAGING_HTTP_PASSWORD_HASH=$hash" \
    -v "$PWD/infra/netcup/Caddyfile:/etc/caddy/Caddyfile:ro" \
    -v "$tmp/staging-oauth.caddy:/etc/caddy/staging/staging.caddy:ro" \
    caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
python3 -m unittest scripts/test_identity_google.py scripts/test_google_readiness.py
python3 -m unittest scripts/test_staging_mail_readiness.py
python3 -m py_compile infra/identity/check-staging-mail-readiness.py
python3 -m unittest scripts/test_staging_app_roles.py
python3 -m py_compile infra/identity/prepare-staging-app-roles.py
python3 -m py_compile infra/identity/google_readiness.py
python3 -m unittest scripts/test_identity_backup_units.py
python3 -m unittest scripts/test_staging_role_mapper.py
python3 -m py_compile infra/identity/prepare-staging-role-mapper.py
python3 -m unittest scripts/test_staging_role_readiness.py
python3 -m py_compile infra/identity/check-staging-app-roles.py
python3 -m unittest scripts/test_staging_backchannel.py
python3 -m py_compile infra/identity/prepare-staging-backchannel.py
# The production configuration is validated without creating networks or services.
docker compose -f infra/identity/compose.production.yml config --quiet
bash -n infra/identity/bootstrap-production.sh
if python3 -c "import yaml" 2>/dev/null; then
    python3 -m unittest scripts/test_production_identity.py
else
    /usr/bin/python3 -m unittest scripts/test_production_identity.py
fi
python3 -m unittest scripts/test_production_proxy.py scripts/test_production_proxy_transition.py
python3 -m py_compile infra/identity/check-production-proxy.py infra/identity/production_proxy_plan.py infra/identity/production_proxy_transition.py infra/identity/transition-production-proxy.py
# Compose validation uses disposable env files in a temporary project directory.
cp infra/netcup/compose.yml infra/netcup/compose.staging-proxy.yml "$tmp/"
touch "$tmp/staging-proxy.env" "$tmp/app.env"
POSTGRES_PASSWORD=ci-only-db docker compose --project-directory "$tmp" \
    -f "$tmp/compose.yml" -f "$tmp/compose.staging-proxy.yml" config --format json > "$tmp/before.json"
POSTGRES_PASSWORD=ci-only-db docker compose --project-directory "$tmp" \
    -f "$tmp/compose.yml" -f "$tmp/compose.staging-proxy.yml" \
    -f "$PWD/infra/identity/compose.production-proxy.yml" config --format json > "$tmp/after.json"
PYTHONPATH=infra/identity python3 - "$tmp/before.json" "$tmp/after.json" <<'PYDIFF'
import json
from pathlib import Path
import sys
from production_proxy_plan import validate_overlay
validate_overlay(*(json.loads(Path(path).read_text()) for path in sys.argv[1:]))
PYDIFF
cp infra/identity/auth-production.caddy "$tmp/auth-production.caddy"
docker run --rm \
    -e STAGING_HTTP_USER=ci-test -e "STAGING_HTTP_PASSWORD_HASH=$hash" \
    -v "$PWD/infra/netcup/Caddyfile:/etc/caddy/Caddyfile:ro" \
    -v "$tmp/staging.caddy:/etc/caddy/staging/staging.caddy:ro" \
    -v "$tmp/auth-production.caddy:/etc/caddy/staging/auth-production.caddy:ro" \
    caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile

