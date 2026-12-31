#!/usr/bin/env bash
# Retry bounded transient artifact-resolution failures, never failed tests or integrity errors.
set -euo pipefail

# Temporary PR-only formatting diagnostic; remove before merging.
# A changed tree still fails the check, even if its formatted code passes tests.
formatting_required=0
if [[ "${GITHUB_EVENT_NAME:-}" == pull_request &&
      "${GITHUB_HEAD_REF:-}" == feat/scoped-personal-access-tokens &&
      "${1:-}" == verify ]]; then
  ./mvnw -B -ntp -Dstyle.color=never spotless:apply
  if ! git diff --quiet -- src; then
    echo PAT_FORMAT_PATCH_BEGIN
    git diff -- src
    echo PAT_FORMAT_PATCH_END
    formatting_required=1
  fi
fi

delay=${MAVEN_RETRY_DELAY_SECONDS:-45}
jitter=${MAVEN_RETRY_JITTER_SECONDS:-15}
if ! [[ "$delay" =~ ^(0|[1-9][0-9]?)$ && "$delay" -le 60 &&
        "$jitter" =~ ^(0|[1-9][0-9]?)$ && "$jitter" -le 15 ]]; then
  echo 'Invalid Maven retry delay or jitter' >&2
  exit 2
fi

log=$(mktemp)
trap 'rm -f -- "$log"' EXIT

retryable_resolution_failure() {
  local problem='^\[(ERROR|FATAL)\].*(could not transfer artifact|could not be resolved|failed to collect dependencies|could not resolve dependencies|non-resolvable (parent|import) POM)'
  local transient='(HTTP (status( code)?|response( code)?)|status code):?[[:space:]]*(408|429|500|502|503|504)([^0-9]|$)|read timed out|connection (reset|timed out)|temporary failure in name resolution'
  local definitive='^\[(ERROR|FATAL|WARNING)\].*(Tests run:.*(Failures|Errors):[[:space:]]*[1-9][0-9]*|there are test (failures|errors)|compilation (failure|error)|checksum (validation failed|failure|mismatch)|invalid signature|PKIX path building failed|certificate verify failed|HTTP (status( code)?|response( code)?)[: ]+(401|403|404|407)([^0-9]|$))'
  if grep -Eiq "$definitive" "$log"; then
    return 1
  fi
  grep -Ei "$problem" "$log" | grep -Ei "$transient" > /dev/null
}

max_attempts=3
for ((attempt=1; attempt<=max_attempts; attempt++)); do
  if ./mvnw -B -ntp -Dstyle.color=never "$@" 2>&1 | tee "$log"; then
    exit "$formatting_required"
  else
    status=$?
  fi
  if (( attempt == max_attempts )) || ! retryable_resolution_failure; then
    exit "$status"
  fi
  wait_seconds=$((delay * (2 ** (attempt - 1)) + RANDOM % (jitter + 1)))
  echo "::warning::Transient Maven artifact resolution failure; retry $attempt/$((max_attempts - 1)) in ${wait_seconds}s."
  sleep "$wait_seconds"
done
