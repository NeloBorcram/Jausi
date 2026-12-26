#!/bin/bash
# Forced SSH command. Only the server administrator installs it.
# Stage key can upload; production key can inspect, promote a verified candidate or roll back.
set -euo pipefail
umask 077
stage=/opt/jausi-staging
prod=/opt/jausi-netcup
mode=${1:-}
[[ "$mode" == stage || "$mode" == production ]] || exit 2
exec 9>/run/lock/jausi-release.lock
flock -w 180 9
# Serialize with an existing legacy deployment while migrating its key.
exec 8>"$prod/.deploy.lock"
flock -w 180 8

fail() { echo "$*" >&2; exit 1; }
checksum() { sha256sum "$1" | cut -d' ' -f1; }
atomic_copy() {
    local target=$2 tmp
    tmp=$(mktemp "${target}.XXXXXX")
    cp -- "$1" "$tmp"
    chmod 0644 "$tmp"
    mv -T -- "$tmp" "$target"
}
record() {
    local target=$1 text=$2 tmp
    tmp=$(mktemp "${target}.XXXXXX")
    printf '%s\n' "$text" > "$tmp"
    mv -T -- "$tmp" "$target"
}
valid_release() {
    local manifest=$1 jar=$2 entry
    [[ -s "$manifest" && -s "$jar" ]] || return 1
    entry=$(cat "$manifest")
    [[ "$entry" =~ ^([0-9a-f]{40}|legacy)\ ([0-9a-f]{64})$ ]] || return 1
    [[ "$(checksum "$jar")" == "${BASH_REMATCH[2]}" ]]
}
health() {
    local upstream=$1
    for attempt in {1..30}; do
        if (cd "$prod" && docker compose exec -T caddy wget -q -T 3 -O /dev/null "http://$upstream:8080/actuator/health"); then
            return 0
        fi
        sleep 3
    done
    return 1
}
start_app() {
    local dir=$1 service=$2
    (cd "$dir" && docker compose up -d postgres && docker compose up -d --force-recreate "$service") &&
        health "$service"
}
same_migrations() { /usr/local/sbin/jausi-release-migrations "$1" "$2"; }
migration_approval=/etc/jausi/approved-migration
verify_migration_approval() {
    local approval_dir age modified now
    approval_dir=$(dirname "$migration_approval")
    [[ -d "$approval_dir" && ! -L "$approval_dir" && -f "$migration_approval" && ! -L "$migration_approval" ]] || return 1
    [[ "$(stat -c '%u:%a' "$approval_dir")" == "$(id -u):700" ]] || return 1
    [[ "$(stat -c '%u:%a' "$migration_approval")" == "$(id -u):600" ]] || return 1
    modified=$(stat -c %Y "$migration_approval")
    now=$(date +%s)
    age=$((now - modified))
    ((age >= 0 && age <= 1800)) || return 1
    [[ "$(cat "$migration_approval")" == "$1"$'\n'"$2" ]]
}

verify_app_profile() {
    python3 -I - "$1" <<'PY'
import json
import re
import subprocess
import sys

prefixes = ("OIDC_", "JAUSI_IDENTITY_", "SPRING_PROFILES_", "SPRING_CONFIG_", "SPRING_SECURITY_OAUTH2_")
settings = {"SPRING_APPLICATION_JSON", "JAVA_TOOL_OPTIONS", "JDK_JAVA_OPTIONS", "_JAVA_OPTIONS"}
command = ["java", "-XX:MaxRAMPercentage=65", "-jar", "/app/app.jar"]


def docker(*args):
    return subprocess.check_output(["docker", *args], timeout=30, stderr=subprocess.DEVNULL)


def legacy(names):
    return not any(name.startswith(prefixes) or name in settings for name in names)

def existing_oidc(rendered, live_entries):
    protected = prefixes + ("JAUSI_ADMIN_", "JAUSI_SESSIONS_")
    expected = {
        "SPRING_PROFILES_ACTIVE": "identity",
        "OIDC_CLIENT_ID": "jausi",
        "OIDC_ISSUER_URI": "https://auth.jausi.at/realms/jausi",
        "OIDC_REDIRECT_URI": "https://app.jausi.at/login/oauth2/code/keycloak",
    }

    def relevant(name):
        return name.startswith(protected) or name in settings

    pairs = [entry.split("=", 1) for entry in live_entries if relevant(entry.partition("=")[0])]
    live = dict(pairs)
    desired = {key: value for key, value in rendered.items() if relevant(key)}
    secret = desired.get("OIDC_CLIENT_SECRET")
    return (len(live) == len(pairs) and live == desired and isinstance(secret, str)
            and re.fullmatch(r"[A-Za-z0-9_-]{20,128}", secret)
            and desired == dict(expected, OIDC_CLIENT_SECRET=secret))


try:
    model = json.loads(docker("compose", "config", "--format", "json"))
    service = model["services"]["app"]
    container_id, = docker("compose", "ps", "-q", "app").decode().split()
    live, = json.loads(docker("inspect", container_id))
    config = live["Config"]
    names = [entry.partition("=")[0] for entry in config["Env"]]
    labels = config["Labels"]
    rendered_env = service.get("environment", {})
    valid = (model["name"] == "jausi-netcup"
             and isinstance(rendered_env, dict)
             and service["command"] == config["Cmd"] == command
             and not service.get("entrypoint")
             and live["State"]["Running"] is True
             and labels["com.docker.compose.project"] == "jausi-netcup"
             and labels["com.docker.compose.service"] == "app")
    mode, = sys.argv[1:]
    valid = valid and ((mode == "legacy" and legacy(rendered_env) and legacy(names))
                       or (mode == "existing-oidc" and existing_oidc(rendered_env, config["Env"])))
except (KeyError, TypeError, ValueError, OSError, subprocess.SubprocessError):
    valid = False
raise SystemExit(0 if valid else 1)
PY
}

read -r -t 20 -n 180 header || fail "No release request"
if [[ "$mode" == stage ]]; then
    [[ "$header" =~ ^([0-9a-f]{40})\ ([0-9a-f]{64})$ ]] || fail "Invalid staging release"
    digest=${BASH_REMATCH[2]}
    cd "$stage"
    free_kb=$(df --output=avail -k . | tail -n 1)
    ((free_kb >= 2 * 1024 * 1024)) || fail "Staging needs at least 2 GB free disk"
    # Conservative guard when starting an inactive staging stack on the small VPS.
    if ! docker compose ps --status running --services | grep -Fxq staging-app; then
        available_kb=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)
        ((available_kb >= 1400 * 1024)) || fail "Insufficient available RAM for staging"
    fi
    incoming=$(mktemp .incoming.XXXXXX)
    trap 'rm -f -- "$incoming"' EXIT
    timeout 180 head -c 209715201 > "$incoming"
    size=$(stat -c %s "$incoming")
    ((size > 0 && size <= 209715200)) || fail "Invalid artifact size"
    [[ "$(checksum "$incoming")" == "$digest" ]] || fail "Artifact checksum mismatch"
    # Force replacement of the staged candidate only, never production.
    rm -f staged.release
    if [[ -f app.jar ]]; then
        docker compose up -d --wait --wait-timeout 60 postgres
        JAUSI_DIRECTORY="$stage" /usr/local/sbin/jausi-backup || fail "Staging backup failed"
    fi
    chmod 0644 "$incoming"
    mv -T -- "$incoming" app.jar
    if ! start_app "$stage" staging-app; then
        docker compose stop staging-app || true
        fail "Staging failed; no promotable candidate"
    fi
    record staged.release "$header"
    echo "Staged $header"
    exit 0
fi

cd "$prod"
if [[ "$header" == status ]]; then
    valid_release release.current app.jar || fail "No verified current release"
    printf 'Production: %s\n' "$(cat release.current)"
    if valid_release "$stage/staged.release" "$stage/app.jar"; then
        printf 'Staging: %s\n' "$(cat "$stage/staged.release")"
    else
        echo "Staging: no verified candidate"
    fi
    exit 0
fi
if [[ "$header" == backup-production ]]; then
    valid_release release.current app.jar || fail "No verified current release"
    /usr/local/sbin/jausi-backup >/dev/null || fail "Production backup failed"
    echo "Production app backup verified"
    exit 0
fi
if [[ "$header" =~ ^(promote|promote-v0|promote-app-only|promote-existing-oidc-app)\ ([0-9a-f]{40})\ ([0-9a-f]{64})\ ([0-9a-f]{40})$ ]]; then
    promotion=${BASH_REMATCH[1]}
    target="${BASH_REMATCH[2]} ${BASH_REMATCH[3]}"
    baseline=${BASH_REMATCH[4]}
    [[ "${target%% *}" != "$baseline" ]] || fail "Candidate must differ from compatibility baseline"
    valid_release "$stage/staged.release" "$stage/app.jar" || fail "No healthy staged candidate"
    [[ "$(cat "$stage/staged.release")" == "$target" ]] || fail "Staged revision/checksum changed"
    if [[ "$promotion" == promote-app-only ]]; then
        verify_app_profile legacy || fail "App-only promotion requires the standard legacy application configuration"
    elif [[ "$promotion" == promote-existing-oidc-app ]]; then
        verify_app_profile existing-oidc || fail "Existing OIDC promotion requires matching standard production OIDC settings"
    fi
    source_jar="$stage/app.jar"
elif [[ "$header" =~ ^rollback\ ([0-9a-f]{40}|legacy)$ ]]; then
    revision=${BASH_REMATCH[1]}
    valid_release release.current app.jar || fail "No verified current release"
    [[ "$(cut -d' ' -f1 release.current)" == "$revision" ]] || fail "Production revision changed"
    valid_release release.previous app.jar.previous || fail "No verified previous release"
    same_migrations app.jar app.jar.previous || fail "Rollback requires an approved schema recovery plan"
    target=$(cat release.previous)
    source_jar=app.jar.previous
else
    fail "Unsupported production release request"
fi

# Never invent a baseline for an untracked or interrupted production deployment.
valid_release release.current app.jar || fail "Production state requires manual recovery"
current=$(cat release.current)
if [[ -n "${baseline:-}" ]]; then
    [[ "${current%% *}" == "$baseline" ]] ||
        fail "Production revision changed since compatibility testing"
fi
if [[ "$current" == "$target" ]]; then
    health app || fail "Production unhealthy"
    echo "Already at $current"
    exit 0
fi
# Check before touching either release; the new JAR is private to this operation.
candidate=$(mktemp .candidate.XXXXXX)
trap 'rm -f -- "$candidate"' EXIT
cp -- "$source_jar" "$candidate"
[[ "$(checksum "$candidate")" == "${target#* }" ]] || fail "Candidate checksum mismatch"
compatible=false
if same_migrations app.jar "$candidate"; then
    compatible=true
else
    [[ "${promotion:-}" != promote-existing-oidc-app ]] || fail "Existing OIDC app promotion cannot change migrations"
    /usr/local/sbin/jausi-release-migrations --append-only app.jar "$candidate" ||
        fail "Existing migrations changed, were removed, or cannot be verified"
    # The v0 request comes through the individually approved, production-only key.
    # Its staged artifact and baseline are already bound above; CI must verify N-1.
    # Legacy promotion retains the exact administrator marker protocol.
    if [[ "${promotion:-}" != promote-v0 ]]; then
        verify_migration_approval "$current" "$target" ||
            fail "Schema promotion needs a fresh administrator approval for these exact releases"
    fi
fi
# For a schema change, quiesce the only production database writer before the recovery point.
# Before the artifact changes, a failed preflight can safely restart the current app.
abort_schema_preflight() {
    start_app "$prod" app || fail "$1; existing app restart failed"
    fail "$1; previous app restarted, database unchanged"
}
if [[ "$compatible" == false ]]; then
    docker compose stop app || abort_schema_preflight "Cannot stop production app"
    /usr/local/sbin/jausi-backup || abort_schema_preflight "Production backup failed"
    if [[ "${promotion:-}" != promote-v0 ]]; then
        verify_migration_approval "$current" "$target" ||
            abort_schema_preflight "Schema promotion approval expired or changed during backup"
        rm -- "$migration_approval" || abort_schema_preflight "Cannot consume schema promotion approval"
    fi
else
    /usr/local/sbin/jausi-backup || fail "Production backup failed; nothing changed"
fi
atomic_copy app.jar app.jar.previous
record release.previous "$current"
# A failed or interrupted migration must not be mistaken for a healthy release.
rm -f release.current
atomic_copy "$candidate" app.jar
if start_app "$prod" app && { [[ "${promotion:-}" != promote-existing-oidc-app ]] || verify_app_profile existing-oidc; }; then
    record release.current "$target"
    atomic_copy app.jar app.jar.last-good
    echo "Production: $target"
    exit 0
fi
if [[ "$compatible" == true ]]; then
    atomic_copy app.jar.previous app.jar
    if start_app "$prod" app; then
        record release.current "$current"
        fail "Release failed; previous compatible artifact restored"
    fi
fi
docker compose stop app || true
fail "Production release failed; preserved previous JAR and backup. Manual schema review required, no database restoration performed."
