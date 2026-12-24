#!/usr/bin/env bash
# Retry once for Maven artifact resolution rate limits, never for a failed test.
set -euo pipefail
log=$(mktemp)
trap 'rm -f -- "$log"' EXIT
if ./mvnw -B -ntp "$@" 2>&1 | tee "$log"; then
  exit 0
else
  status=$?
fi
if grep -Eq '\[ERROR\].*(Could not transfer artifact|could not be resolved|Failed to collect dependencies).*429' "$log"; then
  echo "::warning::Maven artifact resolution was rate-limited (HTTP 429); retrying once."
  sleep "${MAVEN_RETRY_DELAY_SECONDS:-15}"
  ./mvnw -B -ntp "$@"
else
  exit "$status"
fi
