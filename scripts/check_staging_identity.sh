#!/bin/bash
# CI-only configuration check. All values below are disposable test placeholders.
set -euo pipefail
cd "$(dirname "$0")/.."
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
