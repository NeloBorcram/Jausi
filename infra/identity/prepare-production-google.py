#!/usr/bin/env python3
"""Prepare a disabled production Google broker after separate Identity-stack approval."""
import fcntl
import getpass
import json
import os
import re
import subprocess
import sys

CONTAINER = "jausi-production-identity-production-keycloak-1"
CONFIG = "/tmp/jausi-kcadm/config"
ADMIN = ["docker", "exec", "-i", CONTAINER, "/opt/keycloak/bin/kcadm.sh"]
BASE = "http://127.0.0.1:8080/admin/realms/jausi"
PROVIDER = "/identity-provider/instances"


def read(path=""):
    return json.loads(subprocess.check_output(
        ADMIN + ["get", BASE + path, "--config", CONFIG],
        text=True, stderr=subprocess.DEVNULL,
    ))


def main():
    if os.geteuid() != 0 or not sys.stdin.isatty() or sys.argv[1:] != ["--prepare-disabled"]:
        raise RuntimeError("Run as root, interactively, with --prepare-disabled")
    with open("/run/lock/jausi-release.lock", "a", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        project = subprocess.check_output(
            ["docker", "inspect", "-f",
             '{{index .Config.Labels "com.docker.compose.project"}}', CONTAINER],
            text=True,
        ).strip()
        if project != "jausi-production-identity":
            raise RuntimeError("Not the production identity stack")
        realm = read()
        if realm.get("realm") != "jausi" or realm.get("verifyEmail") is not True:
            raise RuntimeError("Unexpected realm or disabled verification")
        if any(provider.get("alias") == "google" for provider in read(PROVIDER)):
            raise RuntimeError("Google already exists; refusing overwrite")
        if not any(flow.get("alias") == "first broker login" and flow.get("builtIn")
                   for flow in read("/authentication/flows")):
            raise RuntimeError("Built-in first broker login flow missing")
        client = input("Separate Google PRODUCTION Client ID: ").strip()
        secret = getpass.getpass("Separate Google PRODUCTION Client Secret: ").strip()
        if not re.fullmatch(r"[A-Za-z0-9._-]+\.apps\.googleusercontent\.com", client):
            raise RuntimeError("Invalid production Client ID")
        if not re.fullmatch(r"[A-Za-z0-9._-]{16,512}", secret):
            raise RuntimeError("Invalid production Client Secret")
        # https://www.keycloak.org/docs/latest/server_admin/
        # A separate review must prove safe local account linking and OTP before enabling.
        payload = {
            "alias": "google", "providerId": "google", "enabled": False,
            "trustEmail": False, "storeToken": False,
            "firstBrokerLoginFlowAlias": "first broker login",
            "config": {"clientId": client, "clientSecret": secret,
                       "defaultScope": "openid profile email", "syncMode": "IMPORT",
                       "useJwksUrl": "true"},
        }
        subprocess.run(
            ADMIN + ["create", BASE + PROVIDER, "-f", "-", "--config", CONFIG],
            input=json.dumps(payload), text=True, check=True,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        current = read(PROVIDER + "/google")
        if (current.get("enabled") is not False
                or current.get("trustEmail") is not False
                or current.get("storeToken") is not False
                or current.get("firstBrokerLoginFlowAlias") != "first broker login"
                or current.get("providerId") != "google"
                or current.get("config", {}).get("clientId") != client):
            raise RuntimeError("Unexpected provider state; inspect before proceeding")
        print("Google broker prepared and disabled. No enable operation performed.")


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as exc:
        sys.exit(str(exc))
    except (OSError, KeyError, TypeError, ValueError, subprocess.SubprocessError):
        sys.exit("Google preparation stopped; inspect production Identity locally before retrying.")
