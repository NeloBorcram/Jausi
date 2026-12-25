#!/usr/bin/env python3
"""Validate the fixed VPS response protocol before publishing an Actions summary."""

import json
import re
import sys

MAX_RESULT_BYTES = 64 * 1024
REVISION = re.compile(r"[0-9a-f]{40}")
DIGEST = re.compile(r"[0-9a-f]{64}")
STATUS_FIELDS = (
    "production_revision", "production_sha256", "staging_revision", "staging_sha256",
)
BACKUP_FIELDS = ("staging_app_backup", "staging_identity_backup")
CONTAINERS = (
    "jausi-staging-identity-staging-keycloak-1", "jausi-staging-staging-app-1",
)
COUNTERS = (
    "invalid_client", "invalid_grant", "identity_provider_login_failure",
    "identity_provider_error", "email_exists", "federated_identity_account_exists",
    "mail_connect_failure", "network_timeout", "ssl_failure", "error_lines", "warning_lines",
)
ACTIONS = frozenset({"status", "diagnostics", "backup-staging"})


def _invalid():
    raise ValueError("Invalid operations result")


def _object(value, keys):
    if type(value) is not dict or set(value) != set(keys):
        _invalid()
    return value


def _matches(pattern, value):
    return type(value) is str and pattern.fullmatch(value) is not None


def validate_result(action: str, payload: object) -> dict:
    """Return a fresh allowlisted result; never copy unexpected response fields."""
    if type(action) is not str or action not in ACTIONS:
        _invalid()
    if action == "status":
        source = _object(payload, STATUS_FIELDS)
        production = source["production_revision"]
        if not (type(production) is str and (_matches(REVISION, production) or production == "legacy")):
            _invalid()
        if not _matches(DIGEST, source["production_sha256"]):
            _invalid()
        staged = source["staging_revision"]
        staged_digest = source["staging_sha256"]
        if not (staged is None and staged_digest is None):
            if not (_matches(REVISION, staged) and _matches(DIGEST, staged_digest)):
                _invalid()
        return {key: source[key] for key in STATUS_FIELDS}

    if action == "diagnostics":
        source = _object(payload, ("window_minutes", "tail_limit", "counts"))
        if (type(source["window_minutes"]) is not int or source["window_minutes"] != 60
                or type(source["tail_limit"]) is not int or source["tail_limit"] != 500):
            _invalid()
        containers = _object(source["counts"], CONTAINERS)
        counts = {}
        for container in CONTAINERS:
            counters = _object(containers[container], COUNTERS)
            if any(type(value) is not int or not 0 <= value <= 1000 for value in counters.values()):
                _invalid()
            counts[container] = {key: counters[key] for key in COUNTERS}
        return {"window_minutes": 60, "tail_limit": 500, "counts": counts}

    if action == "backup-staging":
        source = _object(payload, BACKUP_FIELDS)
        if any(type(value) is not str or value != "verified" for value in source.values()):
            _invalid()
        return {key: "verified" for key in BACKUP_FIELDS}

    _invalid()


def _unique_object(pairs):
    value = {}
    for key, item in pairs:
        if key in value:
            _invalid()
        value[key] = item
    return value


def main() -> int:
    try:
        if len(sys.argv) != 2 or sys.argv[1] not in ACTIONS:
            _invalid()
        raw = sys.stdin.buffer.read(MAX_RESULT_BYTES + 1)
        if len(raw) > MAX_RESULT_BYTES:
            _invalid()
        payload = json.loads(raw.decode("utf-8"), object_pairs_hook=_unique_object)
        validated = validate_result(sys.argv[1], payload)
        print(json.dumps(validated, sort_keys=True))
    except (OSError, ValueError, TypeError, UnicodeError, RecursionError):
        # Never echo the original action, response, parser error or traceback.
        print("Operations result validation failed.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
