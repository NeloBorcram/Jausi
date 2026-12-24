#!/usr/bin/env python3
"""Read-only comparison of both Google brokers before a separately approved cutover."""
import fcntl
import json
import os
import re
import subprocess
import sys

CONFIG = "/tmp/jausi-kcadm/config"
BASE = "http://127.0.0.1:8080/admin/realms/jausi"


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def check_fields(actual, expected, what):
    require(isinstance(actual, dict), f"{what}: malformed representation")
    for key, value in expected.items():
        require(key in actual and type(actual[key]) is type(value)
                and actual[key] == value, f"{what}: unexpected {key}")


def normalize_flow(flow):
    """Match the built-in flow shape, including account verification and MFA.

    See Keycloak's DefaultAuthenticationFlows.java (server-spi-private).
    Unknown executions fail closed, even when present in both environments.
    """
    require(isinstance(flow, list), "Malformed broker flow")
    normalized = []
    for row in flow:
        require(isinstance(row, dict), "Malformed broker execution")
        # Keycloak omits authenticationFlow for ordinary authenticators.
        # Only infer a leaf when a provider ID is present and no flow ID is set.
        if "authenticationFlow" not in row:
            require(isinstance(row.get("providerId"), str) and bool(row["providerId"])
                    and row.get("flowId") is None, "Malformed broker execution metadata")
        subflow = row.get("authenticationFlow", False)
        level, index = row.get("level"), row.get("index")
        require(type(subflow) is bool and type(level) is int and
                type(index) is int and level >= 0 and index >= 0,
                "Malformed broker execution metadata")
        name = row.get("displayName" if subflow else "providerId")
        require(isinstance(name, str), "Missing broker execution name")
        normalized.append((subflow, name.lower(), level, row.get("requirement"), index))

    prefix = [
        (False, "idp-review-profile", 0, "REQUIRED"),
        (True, "user creation or linking", 0, "REQUIRED"),
        (False, "idp-create-user-if-unique", 1, "ALTERNATIVE"),
        (True, "handle existing account", 1, "ALTERNATIVE"),
        (False, "idp-confirm-link", 2, "REQUIRED"),
        (True, "account verification options", 2, "REQUIRED"),
        (False, "idp-email-verification", 3, "ALTERNATIVE"),
        (True, "verify existing account by re-authentication", 3, "ALTERNATIVE"),
        (False, "idp-username-password-form", 4, "REQUIRED"),
        (True, "first broker login - conditional 2fa", 4, "CONDITIONAL"),
        (False, "conditional-user-configured", 5, "REQUIRED"),
    ]
    rows = [row[:4] for row in normalized]
    require(rows[:len(prefix)] == prefix, "Unsafe or unexpected first-broker flow")
    tail = rows[len(prefix):]
    if tail and tail[0] == (False, "conditional-credential", 5, "REQUIRED"):
        tail = tail[1:]
    require(bool(tail) and tail[0] in (
        (False, "auth-otp-form", 5, "ALTERNATIVE"),
        (False, "auth-otp-form", 5, "REQUIRED"),
    ), "Missing active broker OTP execution")
    tail = tail[1:]
    for optional in (
        (False, "webauthn-authenticator", 5, "DISABLED"),
        (False, "auth-recovery-authn-code-form", 5, "DISABLED"),
    ):
        if tail and tail[0] == optional:
            tail = tail[1:]
    require(not tail or tail == [
        (True, "first broker login - conditional organization", 0, "CONDITIONAL"),
        (False, "conditional-user-configured", 1, "REQUIRED"),
        (False, "idp-add-organization-member", 1, "REQUIRED"),
    ], "Unexpected broker execution")
    # Require consistent sibling order; runtime Keycloak may use nonconsecutive indices.
    sibling_indices = {}
    for _, _, level, _, index in normalized:
        require(level == 0 or level - 1 in sibling_indices, "Orphan broker execution")
        require(index > sibling_indices.get(level, -1), "Unordered broker executions")
        sibling_indices = {k: v for k, v in sibling_indices.items() if k <= level}
        sibling_indices[level] = index
    return normalized


def validate_google_pair(staging, production):
    ids, flows = [], []
    for environment, snapshot in (("staging", staging), ("production", production)):
        require(isinstance(snapshot, dict), "Malformed snapshot")
        stage = environment == "staging"
        check_fields(snapshot.get("realm"), {
            "realm": "jausi", "enabled": True,
            "verifyEmail": True, "duplicateEmailsAllowed": False,
        }, environment + " realm")
        provider = snapshot.get("provider")
        check_fields(provider, {
            "alias": "google", "providerId": "google", "enabled": stage,
            "trustEmail": False, "storeToken": False,
            "firstBrokerLoginFlowAlias": "first broker login",
        }, environment + " provider")
        config = provider.get("config")
        check_fields(config, {
            "defaultScope": "openid profile email", "useJwksUrl": "true", "syncMode": "IMPORT",
        }, environment + " Google config")
        client_id = config.get("clientId")
        require(isinstance(client_id, str) and
                re.fullmatch(r"[A-Za-z0-9._-]+\.apps\.googleusercontent\.com", client_id),
                environment + ": malformed Google OAuth client ID")
        ids.append(client_id)
        destination = "app-staging.jausi.at" if stage else "app.jausi.at"
        client = snapshot.get("client")
        check_fields(client, {
            "clientId": "jausi", "enabled": True, "protocol": "openid-connect",
            "publicClient": False, "standardFlowEnabled": True,
            "implicitFlowEnabled": False, "directAccessGrantsEnabled": False,
            "serviceAccountsEnabled": False,
            "redirectUris": [f"https://{destination}/login/oauth2/code/keycloak"],
            "webOrigins": [],
        }, environment + " client")
        check_fields(client.get("attributes"), {"pkce.code.challenge.method": "S256"},
                     environment + " client attributes")
        flows.append(normalize_flow(snapshot.get("flow")))
    require(ids[0] != ids[1], "Google OAuth clients must be separate")
    require(flows[0] == flows[1], "Broker account-linking flows diverge")
    return [dict(subflow=s, execution=n, level=l, requirement=r) for s, n, l, r, _ in flows[0]]


def get_snapshot(environment):
    project = f"jausi-{environment}-identity"
    container = f"{project}-{environment}-keycloak-1"

    def run(args):
        return subprocess.check_output(args, text=True, stderr=subprocess.DEVNULL, timeout=30)

    actual = run(["docker", "inspect", "-f",
                  '{{index .Config.Labels "com.docker.compose.project"}}', container]).strip()
    require(actual == project, "Unexpected identity container")

    def get(path=""):
        return json.loads(run(["docker", "exec", "-i", container, "/opt/keycloak/bin/kcadm.sh",
                               "get", BASE + path, "--config", CONFIG]))

    realm = get()
    providers = get("/identity-provider/instances")
    require(isinstance(providers, list) and len(providers) == 1
            and providers[0].get("alias") == "google", "Unexpected identity providers")
    provider = get("/identity-provider/instances/google")
    clients = get("/clients?clientId=jausi")
    require(isinstance(clients, list) and len(clients) == 1, "Unexpected app clients")
    flows = get("/authentication/flows")
    require(isinstance(flows, list)
            and sum(f.get("alias") == "first broker login" and
                    f.get("builtIn") is True and f.get("topLevel") is True for f in flows) == 1,
            "Built-in top-level broker flow unavailable")
    return dict(realm=realm, provider=provider, client=clients[0],
                flow=get("/authentication/flows/first%20broker%20login/executions"))


def main():
    if os.geteuid() != 0 or sys.argv[1:]:
        raise SystemExit("Run as root, with authenticated private admin CLI contexts in both containers")
    with open("/run/lock/jausi-release.lock", "a", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        flow = validate_google_pair(get_snapshot("staging"), get_snapshot("production"))
        for row in flow:
            print("  " * row["level"] + row["execution"] + ": " + row["requirement"])
        print("Static Google broker comparison passed. Production stays disabled.")
        print("Manually verify the separate GCP clients' exact authorized redirect URIs:")
        for host in ("auth-staging.jausi.at", "auth.jausi.at"):
            print(f"https://{host}/realms/jausi/broker/google/endpoint")
        print("Still required: real staging Google callback, verified email, legacy collision")
        print("without proof denied, existing IdP collision/re-authentication, MFA and session")
        print("revocation acceptance. This audit is not permission to enable production.")


if __name__ == "__main__":
    try:
        main()
    except ValueError as exc:
        # Fixed validation messages only. JSON errors and process output are not emitted.
        if type(exc) is ValueError:
            sys.exit(str(exc))
        sys.exit("Google readiness stopped; inspect privately.")
    except (OSError, KeyError, TypeError, AttributeError, subprocess.SubprocessError):
        sys.exit("Google readiness stopped; inspect privately.")
