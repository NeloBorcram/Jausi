"""Pure, fail-closed plans for the production identity proxy transition."""

import copy
import re

BASE = "compose.yml:compose.staging-proxy.yml"
OVERLAY = "/opt/jausi-production-identity/compose.production-proxy.yml"
WITH_PROXY = f"{BASE}:{OVERLAY}"
AUTH_SOURCE = "/opt/jausi-production-identity/auth-production.caddy"
AUTH_TARGET = "/etc/caddy/staging/auth-production.caddy"
NETWORK = "production-identity-edge"
NETWORK_NAME = "jausi-production-edge"


def update_compose_file(text: str, enable: bool) -> str:
    """Change exactly one canonical assignment, retaining every other byte."""
    lines = text.splitlines(keepends=True)
    assignments = [i for i, line in enumerate(lines)
                   if re.match(r"^[ \t]*(?:export[ \t]+)?COMPOSE_FILE\b", line)]
    if len(assignments) != 1:
        raise ValueError("Expected exactly one COMPOSE_FILE assignment")
    index = assignments[0]
    old, new = (BASE, WITH_PROXY) if enable else (WITH_PROXY, BASE)
    expected = f"COMPOSE_FILE={old}"
    line = lines[index]
    if line.removesuffix("\n").removesuffix("\r") != expected:
        raise ValueError("Unexpected COMPOSE_FILE assignment")
    lines[index] = f"COMPOSE_FILE={new}" + line[len(expected):]
    return "".join(lines)


def validate_overlay(before: dict, after: dict, auth_source: str = AUTH_SOURCE) -> None:
    """Require the entire rendered project to differ only by the intended Caddy additions."""
    candidate = copy.deepcopy(after)
    try:
        network = candidate["networks"].pop(NETWORK)
        # Compose may serialize the absent IPAM settings as an empty object.
        if isinstance(network, dict) and network.get("ipam") == {}:
            network.pop("ipam")
        caddy = candidate["services"]["caddy"]
        attachment = caddy["networks"].pop(NETWORK)
        mounts = caddy["volumes"]
        auth = [entry for entry in mounts if entry["target"] == AUTH_TARGET]
        if network != {"name": NETWORK_NAME, "external": True} or attachment not in (None, {}):
            raise ValueError("Unexpected production identity network")
        if len(auth) != 1:
            raise ValueError("Expected one production identity proxy mount")
        mount = copy.deepcopy(auth[0])
        bind = mount.pop("bind", {})
        if bind not in ({}, {"create_host_path": True}, {"create_host_path": False}):
            raise ValueError("Unexpected bind mount options")
        if mount != {"type": "bind", "source": auth_source, "target": AUTH_TARGET, "read_only": True}:
            raise ValueError("Unexpected production identity proxy mount")
        mounts.remove(auth[0])
    except (KeyError, TypeError, AttributeError) as exc:
        raise ValueError("Invalid production proxy Compose model") from exc
    if candidate != before:
        raise ValueError("Compose overlay changes more than the production identity proxy")
