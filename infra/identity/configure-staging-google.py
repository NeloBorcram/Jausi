#!/usr/bin/env python3
"""Create a Google identity broker in the existing staging realm only."""
import fcntl
import getpass
import json
import os
import re
import subprocess
import sys

CONTAINER = "jausi-staging-identity-staging-keycloak-1"
CONFIG = "/tmp/jausi-kcadm/config"
ADMIN = ["docker", "exec", "-i", CONTAINER, "/opt/keycloak/bin/kcadm.sh"]
INSTANCES = "identity-provider/instances"
PROVIDER = INSTANCES + "/google"
REALM = ["-r", "jausi", "--config", CONFIG]


def read(resource, *args):
    return json.loads(subprocess.check_output(
        ADMIN + ["get", resource, *args], text=True
    ))


def write(action, resource, data):
    # Credentials travel through stdin, not command arguments or log output.
    args = ["-n"] if action == "update" else []
    subprocess.run(
        ADMIN + [action, resource, *args, "-f", "-", *REALM],
        input=json.dumps(data), text=True, check=True,
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


def verify(enabled, client):
    current = read(PROVIDER, *REALM)
    if (current.get("alias") != "google"
            or current.get("providerId") != "google"
            or current.get("enabled") is not enabled
            or current.get("trustEmail") is not False
            or current.get("storeToken") is not False
            or current.get("firstBrokerLoginFlowAlias") != "first broker login"
            or current.get("config", {}).get("clientId") != client):
        raise RuntimeError("Unexpected Google provider configuration")


def main():
    if os.geteuid() != 0 or not sys.stdin.isatty():
        raise SystemExit("Run as root from an interactive SSH terminal")
    with open("/run/lock/jausi-release.lock", "a", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        project = subprocess.check_output(
            ["docker", "inspect", "-f",
             '{{index .Config.Labels "com.docker.compose.project"}}', CONTAINER],
            text=True,
        ).strip()
        if project != "jausi-staging-identity":
            raise RuntimeError("Not the staging identity stack")
        realm = read("realms/jausi", "--config", CONFIG)
        if realm.get("realm") != "jausi" or realm.get("verifyEmail") is not True:
            raise RuntimeError("Unexpected realm or disabled email verification")
        if any(provider.get("alias") == "google"
               for provider in read(INSTANCES, *REALM)):
            raise RuntimeError("Google already exists; refusing to overwrite it")
        flows = read("authentication/flows", *REALM)
        if not any(flow.get("alias") == "first broker login" and flow.get("builtIn")
                   for flow in flows):
            raise RuntimeError("Built-in first broker login flow missing")
        client = input("Google STAGING Client ID: ").strip()
        secret = getpass.getpass("Google STAGING Client Secret: ").strip()
        if not re.fullmatch(r"[A-Za-z0-9._-]+\.apps\.googleusercontent\.com", client):
            raise SystemExit("Invalid Client ID")
        if not re.fullmatch(r"[A-Za-z0-9._-]{16,512}", secret):
            raise SystemExit("Invalid Client Secret")
        # https://www.keycloak.org/docs/latest/server_admin/index.html
        data = {
            "alias": "google", "providerId": "google", "enabled": False,
            "trustEmail": False, "storeToken": False,
            "firstBrokerLoginFlowAlias": "first broker login",
            "config": {"clientId": client, "clientSecret": secret,
                       "defaultScope": "openid profile email", "syncMode": "IMPORT",
                       "useJwksUrl": "true"},
        }
        write("create", INSTANCES, data)
        verify(False, client)
        data["enabled"] = True
        try:
            write("update", PROVIDER, data)
            verify(True, client)
        except Exception:
            data["enabled"] = False
            write("update", PROVIDER, data)
            raise
        print("Google enabled in staging; email verification and first broker login retained")


if __name__ == "__main__":
    main()
