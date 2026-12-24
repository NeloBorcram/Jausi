#!/usr/bin/env python3
"""Prepare one dedicated ID-token Jausi client-role mapper, staging only."""
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys

PROJECT = "jausi-staging-identity"
NAME = "jausi-id-token-client-roles"
MAPPER = "oidc-usermodel-client-role-mapper"
CLAIM = "resource_access.jausi.roles"
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
# https://www.keycloak.org/admin-api/protocol-mappers
CONFIG = {
    "usermodel.clientRoleMapping.clientId": "jausi",
    "claim.name": CLAIM,
    "multivalued": "true",
    "jsonType.label": "String",
    "id.token.claim": "true",
    "access.token.claim": "false",
    "userinfo.token.claim": "false",
    "introspection.token.claim": "false",
    "lightweight.claim": "false",
}


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def valid_id(value):
    return isinstance(value, str) and UUID.fullmatch(value) is not None


def exact(mapper):
    config = mapper.get("config", {})
    return (valid_id(mapper.get("id")) and mapper.get("name") == NAME
            and mapper.get("protocol") == "openid-connect"
            and mapper.get("protocolMapper") == MAPPER and isinstance(config, dict)
            and all(config.get(key) == value for key, value in CONFIG.items()
                    if key != "lightweight.claim")
            and config.get("lightweight.claim", "false") == "false"
            and config.get("usermodel.clientRoleMapping.rolePrefix", "") == "")


def mappings(read, resource):
    result = read(resource)
    require(isinstance(result, list) and all(isinstance(item, dict) for item in result),
            "Malformed mapper list")
    return result


def inspect(read, client):
    direct = f"clients/{client}/protocol-mappers/models"
    owned = mappings(read, direct)
    inherited = []
    scope_ids = set()
    for scope_type in ("default-client-scopes", "optional-client-scopes"):
        for scope in mappings(read, f"clients/{client}/{scope_type}"):
            scope_id = scope.get("id")
            require(valid_id(scope_id) and scope_id not in scope_ids,
                    "Malformed or duplicate client scope")
            scope_ids.add(scope_id)
            inherited.extend(mappings(read, f"client-scopes/{scope_id}/protocol-mappers/models"))
    named = [mapper for mapper in owned if mapper.get("name") == NAME]
    require(len(named) <= 1 and (not named or exact(named[0])),
            "Unexpected dedicated mapper definition")
    for mapper in owned + inherited:
        if named and mapper is named[0]:
            continue
        require(mapper.get("name") != NAME, "Conflicting inherited or duplicate mapper name")
        config = mapper.get("config", {})
        require(isinstance(config, dict), "Malformed mapper configuration")
        if config.get("id.token.claim") == "false":
            continue
        # Keycloak's built-in access-only client-role mapper can omit the ID-token flag.
        # Its OIDC helper includes ID-token claims only for an explicit string "true".
        # https://github.com/keycloak/keycloak/blob/main/services/src/main/java/org/keycloak/protocol/oidc/mappers/OIDCAttributeMapperHelper.java
        # Limit the exception to the known mapper shape; unknown or malformed metadata
        # and explicitly enabled ID-token claims still go through conflict detection.
        if ("id.token.claim" not in config and mapper.get("name") == "client roles"
                and mapper.get("protocol") == "openid-connect"
                and mapper.get("protocolMapper") == MAPPER
                and config.get("claim.name") == "resource_access.${client_id}.roles"
                and config.get("access.token.claim") == "true"):
            continue
        claim = config.get("claim.name", "")
        require(isinstance(claim, str), "Malformed mapper claim")
        # Reject resource_access parent, dynamic client-role claims and escaped variants.
        # Other clients' roles are not needed in a Jausi ID token.
        require("resource_access" not in claim.replace("\\", "")
                and "script" not in str(mapper.get("protocolMapper", "")).lower()
                and not (mapper.get("protocolMapper") == MAPPER and not claim),
                "Potentially conflicting ID-token role claim")
    return bool(named)


def prepare_mapper(project, read, write):
    require(project == PROJECT, "Not the staging identity stack")
    clients = read("clients", "-q", "clientId=jausi", "-q", "max=2")
    require(isinstance(clients, list) and len(clients) == 1
            and isinstance(clients[0], dict) and clients[0].get("clientId") == "jausi"
            and valid_id(clients[0].get("id")), "Expected one Jausi client")
    client = clients[0]["id"]
    if inspect(read, client):
        return False
    write(f"clients/{client}/protocol-mappers/models", {
        "name": NAME, "protocol": "openid-connect", "protocolMapper": MAPPER,
        "config": CONFIG.copy(),
    })
    require(inspect(read, client), "Dedicated mapper not confirmed")
    return True


def cli_helpers():
    filename = Path(__file__).with_name("prepare-staging-app-roles.py")
    spec = importlib.util.spec_from_file_location("staging_roles", filename)
    helper = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(helper)
    return helper


def main():
    require(os.geteuid() == 0 and sys.stdin.isatty() and sys.stderr.isatty()
            and bool(os.environ.get("SSH_CONNECTION")),
            "Run as root in an interactive private SSH terminal")
    helper = cli_helpers()
    os.umask(0o077)
    fd = os.open(helper.LOCK, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "r+b") as lock:
        info = os.fstat(lock.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_uid == 0
                and info.st_mode & 0o022 == 0, "Untrusted release lock")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        staging = helper.project(helper.CONTAINER)
        require(staging == PROJECT and helper.project(helper.DATABASE) == PROJECT,
                "Not the staging identity stack")
        realm = helper.read()
        require(realm.get("realm") == "jausi" and realm.get("verifyEmail") is True,
                "Unexpected realm or disabled verification")
        require(input("Type PREPARE STAGING MAPPER to add only the dedicated client-role claim: ")
                == "PREPARE STAGING MAPPER", "Cancelled")

        def write(resource, representation):
            helper.backup_staging()
            subprocess.run(helper.ADMIN + ["create", helper.BASE + "/" + resource, "-f", "-",
                                           "--config", helper.CONFIG],
                           input=json.dumps(representation), text=True, env=helper.DOCKER_ENV,
                           check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           timeout=30)

        changed = prepare_mapper(staging, helper.read, write)
        print("Dedicated staging ID-token role mapper verified." if changed else
              "Dedicated staging ID-token role mapper already present.")
        print("No role grants or MFA/app activation. Verify fresh signed ID-token role claims.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, ValueError, OSError, TypeError, KeyError, subprocess.SubprocessError):
        sys.exit("Staging mapper preparation stopped; inspect privately before any retry.")
