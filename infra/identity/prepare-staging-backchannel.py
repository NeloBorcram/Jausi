#!/usr/bin/env python3
"""Check or configure the exact private Keycloak logout callback in staging only."""
import argparse
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import urllib.error
import urllib.request

PROJECT = "jausi-staging-identity"
APP = "jausi-staging-staging-app-1"
EDGE = "jausi-staging-edge"
URL = "http://staging-app:8080/api/auth/backchannel-logout"
PUBLIC_URL = "https://app-staging.jausi.at/api/auth/backchannel-logout"
# https://www.keycloak.org/docs-api/26.8.0/javadocs/org/keycloak/protocol/oidc/OIDCConfigAttributes.html
URL_ATTRIBUTE = "backchannel.logout.url"
SESSION_ATTRIBUTE = "backchannel.logout.session.required"
OFFLINE_ATTRIBUTE = "backchannel.logout.revoke.offline.tokens"
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
APP_SETTINGS = {
    "SPRING_PROFILES_ACTIVE": "identity",
    "OIDC_ISSUER_URI": "https://auth-staging.jausi.at/realms/jausi",
    "OIDC_CLIENT_ID": "jausi",
    "JAUSI_IDENTITY_LIVE_SESSION_SOURCE_ENABLED": "true",
    "JAUSI_IDENTITY_STRICT_SESSION_VALIDATION": "true",
    "JAUSI_IDENTITY_BACKCHANNEL_LOGOUT_ENABLED": "true",
}
CLIENT_FIELDS = {
    "clientId": "jausi",
    "protocol": "openid-connect",
    "enabled": True,
    "publicClient": False,
    "standardFlowEnabled": True,
    "implicitFlowEnabled": False,
    "directAccessGrantsEnabled": False,
    "frontchannelLogout": False,
    "redirectUris": ["https://app-staging.jausi.at/login/oauth2/code/keycloak"],
}


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def validate_client(client, client_id):
    require(isinstance(client, dict) and client.get("id") == client_id
            and all(type(client.get(k)) is type(v) and client[k] == v
                    for k, v in CLIENT_FIELDS.items())
            and client.get("adminUrl") in (None, "")
            and isinstance(client.get("attributes"), dict)
            and all(isinstance(k, str) and isinstance(v, str)
                    for k, v in client["attributes"].items()),
            "Unsafe or unexpected client configuration")
    attrs = client["attributes"]
    require(attrs.get("pkce.code.challenge.method") == "S256",
            "Unexpected PKCE configuration")
    require(attrs.get(OFFLINE_ATTRIBUTE, "false") == "false",
            "Unexpected offline-token revocation setting")
    require(attrs.get(URL_ATTRIBUTE, "") in ("", URL)
            and attrs.get(SESSION_ATTRIBUTE, "true") == "true",
            "Conflicting callback configuration")
    if attrs.get(URL_ATTRIBUTE) == URL:
        require(attrs.get(SESSION_ATTRIBUTE) == "true",
                "Existing callback has no explicit session requirement")


def inspect_client(read):
    realm = read()
    require(isinstance(realm, dict) and realm.get("realm") == "jausi"
            and realm.get("verifyEmail") is True, "Unexpected realm configuration")
    clients = read("clients", "-q", "clientId=jausi", "-q", "max=2")
    require(isinstance(clients, list) and len(clients) == 1
            and isinstance(clients[0], dict) and clients[0].get("clientId") == "jausi"
            and isinstance(clients[0].get("id"), str)
            and UUID.fullmatch(clients[0]["id"]) is not None, "Ambiguous staging client")
    client_id = clients[0]["id"]
    client = read(f"clients/{client_id}")
    validate_client(client, client_id)
    return client


def prepare_binding(project, read, write, *, apply=False):
    require(project == PROJECT, "Not the staging identity stack")
    client = inspect_client(read)
    attrs = client["attributes"]
    if attrs.get(URL_ATTRIBUTE) == URL:
        return "already-configured"
    if not apply:
        return "missing"
    expected = attrs | {URL_ATTRIBUTE: URL, SESSION_ATTRIBUTE: "true"}
    resource = "clients/" + client["id"]
    # https://www.keycloak.org/docs-api/latest/rest-api/
    # Send the complete attribute map only; never round-trip masked credentials.
    write(resource, {"attributes": expected})
    confirmed = read(resource)
    validate_client(confirmed, client["id"])
    require(confirmed["attributes"] == expected, "Callback update not confirmed")
    return "configured"


def validate_app_environment(values, client_id):
    expected = APP_SETTINGS | {"JAUSI_IDENTITY_APPLICATION_CLIENT_UUID": client_id}
    require(all(values.get(k) == v for k, v in expected.items()),
            "Strict staging callback is not enabled in the running app")


def validate_route_statuses(public_statuses, private_status):
    require(public_statuses == [404, 404, 404, 404] and private_status == 400,
            "Expected public deny and private invalid-token rejection")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def public_status(url, method):
    # No credentials are sent; ignore ambient proxies and never follow a redirect.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    data = b"logout_token=x" if method == "POST" else None
    request = urllib.request.Request(url, data=data, method=method)
    try:
        with opener.open(request, timeout=5) as response:
            return response.status
    except urllib.error.HTTPError as error:
        error.close()
        return error.code


def network_details(helper, container, database_network):
    response = helper.output(["docker", "inspect", "-f",
                              "{{json .NetworkSettings.Networks}}", container])
    networks = json.loads(response)
    require(isinstance(networks, dict) and set(networks) == {EDGE, database_network},
            "Unexpected staging container networks")
    binding = helper.output(["docker", "inspect", "-f",
                             "{{json .HostConfig.PortBindings}}", container])
    require(json.loads(binding) in (None, {}), "Container exposes a host port")
    return networks[EDGE]


def verify_runtime(helper, client_id):
    require(helper.project(APP) == "jausi-staging", "Unexpected app project")
    app_edge = network_details(helper, APP, "jausi-staging_database")
    identity_edge = network_details(helper, helper.CONTAINER,
                                    "jausi-staging-identity_identity-database")
    require(app_edge.get("NetworkID") and app_edge["NetworkID"] == identity_edge.get("NetworkID")
            and "staging-app" in (app_edge.get("Aliases") or []),
            "Staging callback network identity does not match")
    # Read only nonsecret, fixed keys from the running container environment.
    keys = [*APP_SETTINGS, "JAUSI_IDENTITY_APPLICATION_CLIENT_UUID"]
    settings = {}
    for key in keys:
        settings[key] = helper.output(["docker", "exec", APP, "printenv", key]).rstrip("\n")
    validate_app_environment(settings, client_id)
    public = [public_status(path, method) for path in (PUBLIC_URL, PUBLIC_URL + "/probe")
              for method in ("GET", "POST")]
    # Verify from Keycloak itself with an intentionally invalid token.
    body = "logout_token=x"
    request = (f"POST /api/auth/backchannel-logout HTTP/1.1\r\n"
               f"Host: staging-app:8080\r\nContent-Type: application/x-www-form-urlencoded\r\n"
               f"Content-Length: {len(body)}\r\nConnection: close\r\n\r\n{body}")
    command = 'exec 3<>/dev/tcp/staging-app/8080; printf "%s" "$1" >&3; IFS= read -r -t 5 status <&3; printf "%s\\n" "$status"'
    status_line = helper.output(["docker", "exec", helper.CONTAINER, "bash", "-ec",
                                 command, "probe", request]).strip()
    match = re.fullmatch(r"HTTP/1\.[01] ([0-9]{3})(?: [^\r\n]*)?", status_line)
    require(match is not None, "Unexpected private response")
    validate_route_statuses(public, int(match.group(1)))


def cli_helpers():
    filename = Path(__file__).with_name("prepare-staging-app-roles.py")
    spec = importlib.util.spec_from_file_location("staging_roles", filename)
    helper = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(helper)
    return helper


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Explicitly configure missing binding")
    options = parser.parse_args()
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
        before = inspect_client(helper.read)
        verify_runtime(helper, before["id"])
        current = prepare_binding(staging, helper.read, None)
        if current == "already-configured":
            print("Exact private callback already configured; runtime negative probes passed.")
        elif not options.apply:
            print("Private callback missing; runtime negative probes passed. No change made.")
        else:
            require(input("Type CONFIGURE STAGING BACKCHANNEL after team approval and retention review: ")
                    == "CONFIGURE STAGING BACKCHANNEL", "Cancelled")

            def write(resource, representation):
                helper.backup_staging()
                latest = inspect_client(helper.read)
                require(resource == "clients/" + before["id"]
                        and latest["id"] == before["id"]
                        and latest["attributes"] == before["attributes"]
                        and representation == {"attributes": before["attributes"] | {
                            URL_ATTRIBUTE: URL, SESSION_ATTRIBUTE: "true"}},
                        "Client changed during preparation")
                verify_runtime(helper, before["id"])
                subprocess.run(helper.ADMIN + ["update", helper.BASE + "/" + resource,
                                               "-n", "-f", "-", "--config", helper.CONFIG],
                               input=json.dumps(representation), text=True, env=helper.DOCKER_ENV,
                               check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                               timeout=30)

            require(prepare_binding(staging, helper.read, write, apply=True) == "configured",
                    "Unexpected concurrent callback change")
            verify_runtime(helper, before["id"])
            print("Staging callback configured and verified.")
        print("Signed logout delivery, replay, retention and two-browser tests remain required.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, ValueError, OSError, TypeError, KeyError, subprocess.SubprocessError):
        sys.exit("Staging callback preparation stopped; inspect privately before any retry.")
