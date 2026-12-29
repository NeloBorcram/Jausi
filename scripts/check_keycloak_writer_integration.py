#!/usr/bin/env python3
"""Real Keycloak FGAP matrix. Disposable postgres, fixtures, and credentials only.

Uses the hosted installer and support gateway; the only adapter replaces root
kcadm/docker-admin transport with real HTTP to the isolated CI server.
"""
import http.client
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import secrets
import subprocess
import sys
import threading
import time
from urllib.parse import urlencode

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "infra/identity"))
import admin_write_setup as setup

BASE = "quay.io/keycloak/keycloak:26.8.4"
PATCHED = "jausi-keycloak-fgap-ci:26.8.4"
NETWORK = "jausi-fgap-ci"
DB = "jausi-fgap-db"
KC = "jausi-fgap-keycloak"
ADMIN_PASSWORD = secrets.token_urlsafe(24)
DB_PASSWORD = secrets.token_urlsafe(24)
ADMIN = "ci-admin"
REALM = "/admin/realms/jausi"
HOST = "127.0.0.1"


def docker(*args, check=True, **kwargs):
    return subprocess.run(["docker", *args], check=check, timeout=300, **kwargs)


def json_request(method, path, auth=None, value=None, *, expected=(200,), form=None):
    if form is not None:
        body, content_type = urlencode(form).encode(), "application/x-www-form-urlencoded"
    else:
        body = json.dumps(value).encode() if value is not None else None
        content_type = "application/json" if value is not None else None
    status, data = setup.request(HOST, method, path, auth or "", body, content_type)
    if status not in expected:
        # Never publish response bodies or tokens, even from a synthetic realm.
        raise RuntimeError(f"Fixture request {method} returned {status}, expected {expected}")
    return json.loads(data) if data else None


def wait_ready():
    for _ in range(90):
        try:
            oidc = json_request("GET", "/realms/master/.well-known/openid-configuration")
            if oidc["issuer"] == "https://" + setup.ops.HOST + "/realms/master":
                return
        except (OSError, RuntimeError, http.client.HTTPException, KeyError):
            pass
        time.sleep(2)
    docker("logs", "--tail", "60", KC, check=False)
    raise RuntimeError("Keycloak did not become ready")


def start(image):
    docker("run", "-d", "--name", KC, "--network", NETWORK, "-p", "127.0.0.1:8080:8080",
           "-e", "KC_BOOTSTRAP_ADMIN_USERNAME=" + ADMIN,
           "-e", "KC_BOOTSTRAP_ADMIN_PASSWORD=" + ADMIN_PASSWORD,
           "-e", "KC_DB=postgres", "-e", "KC_DB_URL=jdbc:postgresql://" + DB + ":5432/identity",
           "-e", "KC_DB_USERNAME=keycloak", "-e", "KC_DB_PASSWORD=" + DB_PASSWORD,
           "-e", "KC_HTTP_ENABLED=true", "-e", "KC_PROXY_HEADERS=xforwarded",
           "-e", "KC_HOSTNAME=https://" + setup.ops.HOST, image, "start")
    wait_ready()


def admin_token():
    result = json_request("POST", "/realms/master/protocol/openid-connect/token",
                          form=dict(grant_type="password", client_id="admin-cli",
                                    username=ADMIN, password=ADMIN_PASSWORD))
    return "Bearer " + result["access_token"]


def install_transport():
    """Only transport adapts: all permission representations and assertions are real."""
    original_request = setup.request

    def request(ip, method, path, authorization, body=None, content_type=None, port=8080):
        if ip == "local-gateway":
            return original_request(HOST, method, path, authorization, body, content_type, gateway_port)
        return original_request(ip, method, path, authorization, body, content_type, port)

    def get(path, *params):
        if len(params) % 2 or any(params[i] != "-q" for i in range(0, len(params), 2)):
            raise ValueError("Unexpected kcadm query")
        query = urlencode([tuple(p.split("=", 1)) for p in params[1::2]])
        return json_request("GET", REALM + ("/" + path if path else "") + ("?" + query if query else ""),
                            admin_token())

    def create(path, payload):
        json_request("POST", REALM + "/" + path, admin_token(), payload, expected=(201, 204))

    def mutate(method, path, payload):
        if method != "update":
            raise ValueError("Unexpected update operation")
        # Keycloak authorization resource updates can return 201 instead of 204.
        # The real verifier checks the resulting stored policies and permissions.
        json_request("PUT", REALM + ("/" + path if path else ""), admin_token(), payload, expected=(201, 204))

    def assign_scope(resource, enabled):
        json_request("PUT" if enabled else "DELETE", REALM + "/" + resource, admin_token(), expected=(204,))

    def run(*cmd, **kwargs):
        # The verifier's finally block deletes only its exact temporary account.
        prefix = ("docker", "exec", setup.ops.KC, setup.ops.CLI, "delete")
        if cmd[:len(prefix)] != prefix or len(cmd) != 8 or not cmd[5].startswith(setup.ops.BASE + "users/"):
            raise ValueError("Unexpected host command in isolated matrix")
        path = cmd[5].split("/admin/realms/jausi/", 1)[1]
        json_request("DELETE", REALM + "/" + path, admin_token(), expected=(204,))
        return b""

    setup.request = request
    setup.ops.get = get
    setup.ops.create = create
    setup.mutate = mutate
    setup.ops.assign_admin_scope = assign_scope
    setup.ops.run = run


def create_fixture():
    json_request("POST", "/admin/realms", admin_token(),
                 dict(realm="jausi", enabled=True, verifyEmail=True, sslRequired="all"),
                 expected=(201,))
    setup.ops.create("clients", dict(clientId="jausi", enabled=True, protocol="openid-connect",
                                     publicClient=False, standardFlowEnabled=False,
                                     serviceAccountsEnabled=False))
    app = setup.ops.client("jausi")
    roles = setup.role_definitions(app)
    support_user, support_secret = setup.ensure_client(setup.SUPPORT, app)
    role_user, role_secret = setup.ensure_client(setup.ROLES, app)
    setup.provision_policies(app, support_user, role_user, roles)
    return app, roles, support_secret, role_secret


def baseline(app, roles, support_secret, role_secret):
    role_token = setup.token(HOST, setup.ROLES, role_secret)
    support_token = setup.token(HOST, setup.SUPPORT, support_secret)
    # The only acceptable failure is the exact observed HTTP 403, not a setup
    # crash, token error or gateway issue. The installer removes its test user.
    original = setup.request
    observed = []

    def observe(*args, **kwargs):
        status, data = original(*args, **kwargs)
        if args[1] == "GET" and args[3] == role_token and args[2].startswith(REALM + "/users/"):
            observed.append(status)
        return status, data

    setup.request = observe
    try:
        try:
            setup.verify_writers(HOST, app, roles, role_token, support_token, "unused", "local-gateway")
        except ValueError:
            if setup.phase != "temporary account permission probes: role writer view" or observed != [403]:
                raise
            print("PASS reproduced role writer view denial on stock Keycloak 26.8.4", flush=True)
        else:
            raise RuntimeError("Stock image unexpectedly passed; reconsider temporary backport")
    finally:
        setup.request = original


def positive_matrix(app, roles, support_secret, role_secret):
    role_token = setup.token(HOST, setup.ROLES, role_secret)
    support_token = setup.token(HOST, setup.SUPPORT, support_secret)
    # Reuse the production gateway implementation against the real Keycloak.
    global gateway_port
    setup.proxy.TARGETS["staging"] = (HOST, setup.ops.HOST)
    gateway_secret = secrets.token_urlsafe(32)
    handler = setup.proxy.handler_for("staging", gateway_secret, support_secret)
    with ThreadingHTTPServer((HOST, 0), handler) as gateway:
        gateway_port = gateway.server_port
        worker = threading.Thread(target=gateway.serve_forever, daemon=True)
        worker.start()
        try:
            setup.verify_writers(HOST, app, roles, role_token, support_token, gateway_secret, "local-gateway")
        finally:
            gateway.shutdown()
            worker.join(timeout=3)
    print("PASS real Keycloak writer permissions and restricted support operations", flush=True)


def main():
    setup.ops.select("staging")
    install_transport()
    try:
        docker("network", "create", NETWORK)
        docker("run", "-d", "--name", DB, "--network", NETWORK, "-e", "POSTGRES_DB=identity",
               "-e", "POSTGRES_USER=keycloak", "-e", "POSTGRES_PASSWORD=" + DB_PASSWORD,
               "postgres:17.7-alpine")
        for _ in range(45):
            ready = docker("exec", DB, "pg_isready", "-U", "keycloak", "-d", "identity",
                           check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if ready.returncode == 0:
                break
            time.sleep(1)
        else:
            raise RuntimeError("PostgreSQL did not become ready")
        start(BASE)
        fixture = create_fixture()
        baseline(*fixture)
        # Keep the same persisted realm and policies, exactly as with the VPS.
        docker("rm", "-f", KC)
        start(PATCHED)
        positive_matrix(*fixture)
        # Re-provision existing policies too, matching a retry of the VPS setup.
        app, roles, support_secret, role_secret = fixture
        support_user = setup.ops.get("clients/" + setup.ops.client(setup.SUPPORT) + "/service-account-user")["id"]
        role_user = setup.ops.get("clients/" + setup.ops.client(setup.ROLES) + "/service-account-user")["id"]
        setup.provision_policies(app, support_user, role_user, roles)
        positive_matrix(app, roles, support_secret, role_secret)
        docker("rm", "-f", KC)
        start(BASE)
        baseline(*fixture)
        print("PASS stock -> patched -> stock rollback with unchanged PostgreSQL realm", flush=True)
    finally:
        docker("rm", "-f", "-v", KC, DB, check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        docker("network", "rm", NETWORK, check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
