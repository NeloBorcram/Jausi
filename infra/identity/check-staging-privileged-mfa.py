#!/usr/bin/env python3
"""Read-only configuration screening; actual signed-token/browser tests remain mandatory.

Use the temporary local kcadm context in the staging Keycloak container.
No server configuration, roles, feature flags or credentials are edited.
References:
https://www.keycloak.org/docs/latest/server_admin/
https://www.keycloak.org/admin-api/protocol-mappers
https://www.keycloak.org/docs-api/latest/javadocs/constant-values.html
"""
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
from urllib.parse import quote

CONTAINER = "jausi-staging-identity-staging-keycloak-1"
CONFIG = "/tmp/jausi-kcadm/config"
ADMIN = ["docker", "exec", "-i", CONTAINER, "/opt/keycloak/bin/kcadm.sh"]
BASE = "http://127.0.0.1:8080/admin/realms/jausi"


def read(path="", *args):
    return json.loads(subprocess.check_output(
        ADMIN + ["get", BASE + path, *args, "--config", CONFIG],
        text=True, stderr=subprocess.DEVNULL,
    ))


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def mappers(client, policy):
    direct = read("/clients/" + client["id"] + "/protocol-mappers/models")
    scopes = read("/clients/" + client["id"] + "/default-client-scopes")
    optional = read("/clients/" + client["id"] + "/optional-client-scopes")
    effective = [(mapper, False) for mapper in direct]
    for scope in scopes:
        effective.extend((mapper, scope.get("name") == "basic") for mapper in
                         read("/client-scopes/" + scope["id"] + "/protocol-mappers/models"))
    all_mappers = effective[:]
    for scope in optional:
        all_mappers.extend((mapper, False) for mapper in
                           read("/client-scopes/" + scope["id"] + "/protocol-mappers/models"))
    for mapper_id in policy["requiredIdTokenMappers"]:
        matching = [mapper for mapper, _ in effective if mapper.get("protocolMapper") == mapper_id]
        require(len(matching) == 1
                and matching[0].get("config", {}).get("id.token.claim") == "true",
                "Required default ID-token ACR/AMR mapper missing or ambiguous")
        require(sum(mapper.get("protocolMapper") == mapper_id for mapper, _ in all_mappers) == 1,
                "Duplicate ACR/AMR mapper")
    auth_time_mappers = 0
    for mapper, default_basic in all_mappers:
        config = mapper.get("config", {})
        claim = config.get("claim.name")
        # Keycloak's default basic scope uses its internal authentication timestamp.
        # https://github.com/keycloak/keycloak/blob/26.8.4/services/src/main/java/org/keycloak/protocol/oidc/OIDCLoginProtocolFactory.java
        if (claim == "auth_time" and default_basic
                and mapper.get("name") == "auth_time"
                and mapper.get("protocol") == "openid-connect"
                and mapper.get("protocolMapper") == "oidc-usersessionmodel-note-mapper"
                and config.get("user.session.note") == "AUTH_TIME"
                and config.get("jsonType.label") == "long"
                and config.get("id.token.claim") == "true"):
            auth_time_mappers += 1
            require(auth_time_mappers == 1, "Duplicate default auth_time mapper")
        else:
            require(claim not in {"acr", "amr", "auth_time"},
                    "Custom mapper could override privileged proof claims")


def flow_checks(alias, policy):
    executions = read("/authentication/flows/" + quote(alias, safe="") + "/executions")
    # Flattened Keycloak execution list includes level and parent flow ordering.
    # This screening deliberately requires the standard level-condition and OTP
    # to be siblings of the same conditional subflow.
    parent = {}
    groups = {}
    for execution in executions:
        level = execution.get("level")
        require(type(level) is int and level >= 0, "Unknown execution hierarchy")
        for key in list(parent):
            if key >= level:
                del parent[key]
        owner = parent.get(level - 1)
        if execution.get("authenticationFlow"):
            parent[level] = execution
            continue
        config_id = execution.get("authenticationConfig")
        config = read("/authentication/config/" + config_id).get("config", {}) if config_id else {}
        provider = execution.get("providerId")
        reference = config.get("default.reference.value")
        if reference == policy["otpReference"]:
            require(provider == policy["localOtpProvider"], "OTP reference on a non-OTP execution")
        # A masked configuration is not evidence; do not infer its actual value.
        if provider == policy["localOtpProvider"] and execution.get("requirement") == "REQUIRED":
            require(reference == policy["otpReference"], "Local OTP reference missing or masked")
            require(config.get("default.reference.maxAge") == str(policy["otpReferenceMaxAgeSeconds"]),
                    "Local OTP reference lifetime is not bounded")
        if owner and owner.get("requirement") == "CONDITIONAL" and execution.get("requirement") == "REQUIRED":
            group = groups.setdefault(owner["id"], set())
            if (provider == policy["levelConditionProvider"]
                    and config.get("loa-condition-level") == str(policy["level"])
                    and config.get("loa-max-age") == str(policy["levelMaxAgeSeconds"])):
                group.add("loa")
            if provider == policy["localOtpProvider"] and reference == policy["otpReference"]:
                group.add("otp")
    require(any(group == {"loa", "otp"} for group in groups.values()),
            "No matching conditional LoA 2 + required local OTP subflow")


def main():
    require(os.geteuid() == 0, "Run as root using staging SSH")
    policy = json.loads(Path(__file__).with_name("privileged-mfa-policy.json").read_text())
    with open("/run/lock/jausi-release.lock", "a", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        project = subprocess.check_output(
            ["docker", "inspect", "-f",
             '{{index .Config.Labels "com.docker.compose.project"}}', CONTAINER],
            text=True,
        ).strip()
        require(project == "jausi-staging-identity", "Not the staging identity stack")
        realm = read()
        require(realm.get("realm") == policy["realm"], "Unexpected realm")
        clients = read("/clients", "-q", "clientId=" + policy["clientId"])
        require(len(clients) == 1 and clients[0]["clientId"] == policy["clientId"],
                "Unexpected client")
        client = clients[0]
        require(client.get("directAccessGrantsEnabled") is False
                and client.get("implicitFlowEnabled") is False, "Unsafe grant enabled")
        keycloak = policy["keycloak"]
        mappers(client, keycloak)
        flows = read("/authentication/flows")
        override = client.get("authenticationFlowBindingOverrides", {}).get("browser")
        browser = realm["browserFlow"]
        if override:
            matching = [f["alias"] for f in flows if f["id"] == override]
            require(len(matching) == 1, "Unknown client browser flow override")
            browser = matching[0]
        flow_checks(browser, keycloak)
        google = read("/identity-provider/instances/google")
        require(google.get("enabled") is True
                and google.get("trustEmail") is False and google.get("storeToken") is False,
                "Unexpected Google broker configuration")
        require(bool(google.get("postBrokerLoginFlowAlias")), "Google has no local post-broker flow")
        flow_checks(google["postBrokerLoginFlowAlias"], keycloak)
        print("Configuration screening passed; signed-token and negative browser proof still required.")
        print("Privileged app functionality must remain disabled until independent acceptance.")


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as exc:
        sys.exit("MFA configuration screening failed: " + str(exc))
    except (OSError, KeyError, TypeError, ValueError, subprocess.SubprocessError):
        sys.exit("MFA configuration screening failed; inspect staging locally.")
