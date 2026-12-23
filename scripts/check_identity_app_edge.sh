#!/bin/bash
# CI-only checks. Disposable test placeholders, no containers or networks created.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -m unittest scripts/test_app_identity_edge.py
python3 -m py_compile infra/identity/app_identity_edge_plan.py
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp infra/netcup/compose.yml infra/netcup/compose.staging-proxy.yml "$tmp/"
touch "$tmp/app.env" "$tmp/staging-proxy.env"
export POSTGRES_PASSWORD=ci-only-db
overlay="$PWD/infra/identity/compose.production-proxy.yml"
app_edge="$PWD/infra/identity/compose.production-app-identity.yml"
base=(docker compose --project-directory "$tmp" -f "$tmp/compose.yml" -f "$tmp/compose.staging-proxy.yml" -f "$overlay")
"${base[@]}" config --format json > "$tmp/before.json"
"${base[@]}" -f "$app_edge" config --format json > "$tmp/after.json"
mkdir "$tmp/staging"
cp infra/netcup/compose.staging.yml "$tmp/staging/compose.yml"
touch "$tmp/staging/app.env"
docker compose --project-directory "$tmp/staging" -f "$tmp/staging/compose.yml" config --format json > "$tmp/staging.json"
PYTHONPATH=infra/identity python3 - "$tmp" <<'PYDIFF'
import json
from pathlib import Path
import sys
from app_identity_edge_plan import validate_app_edge
directory = Path(sys.argv[1])
before, after, staging = [json.loads((directory / filename).read_text())
                          for filename in ("before.json", "after.json", "staging.json")]
validate_app_edge(before, after, "production")
validate_app_edge(staging, staging, "staging")
PYDIFF
