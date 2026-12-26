#!/usr/bin/env python3
"""Private, purpose-limited support interface. No upstream bearer ever leaves this process."""
import base64
import hmac
import http.client
import json
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

UUID = r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}"
USER_PATH = r"/admin/realms/jausi/users/(" + UUID + r")"
SECRET = re.compile(r"[A-Za-z0-9_-]{20,128}")
TARGETS = {
    "staging": ("staging-keycloak", "auth-staging.jausi.at"),
    "production": ("production-keycloak", "auth.jausi.at"),
}
MAX_JSON = 1024 * 1024


def operation(method, path, body):
    """Allow only exact status updates and logout for a canonical Keycloak UUID."""
    if method == "PUT" and body in (b'{"enabled":true}', b'{"enabled":false}'):
        match = re.fullmatch(USER_PATH, path)
        if match:
            return match.group(1), ""
    if method == "POST" and body == b"":
        match = re.fullmatch(USER_PATH + "/logout", path)
        if match:
            return match.group(1), "/logout"
    raise ValueError("Unsupported support operation")


def valid_target(user, subject):
    return (
        isinstance(user, dict)
        and isinstance(subject, str)
        and user.get("id") == subject
        and bool(re.fullmatch(UUID, subject))
        and isinstance(user.get("username"), str)
        and bool(user["username"])
        and not user["username"].casefold().startswith("service-account-")
        and not user.get("serviceAccountClientId")
        and isinstance(user.get("enabled"), bool)
    )


def upstream(host, forwarded, method, path, authorization, body=None, content_type=None):
    connection = http.client.HTTPConnection(host, 8080, timeout=3)
    headers = {
        "Authorization": authorization,
        "X-Forwarded-Proto": "https",
        "X-Forwarded-Port": "443",
        "X-Forwarded-Host": forwarded,
        "Accept": "application/json",
    }
    if content_type:
        headers["Content-Type"] = content_type
    try:
        connection.request(method, path, body, headers)
        response = connection.getresponse()
        data = response.read(MAX_JSON + 1)
        if len(data) > MAX_JSON:
            raise ValueError("Upstream response too large")
        return response.status, data
    finally:
        connection.close()


def access_token(host, forwarded, secret):
    auth = "Basic " + base64.b64encode(("jausi-admin-support:" + secret).encode("ascii")).decode("ascii")
    status, data = upstream(
        host, forwarded, "POST", "/realms/jausi/protocol/openid-connect/token",
        auth, b"grant_type=client_credentials", "application/x-www-form-urlencoded",
    )
    if status != 200:
        raise ValueError("Upstream token unavailable")
    token = json.loads(data)["access_token"]
    if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9._~+/-]+=*", token) or len(token) > 16384:
        raise ValueError("Upstream token unavailable")
    return "Bearer " + token


def support_operation(host, forwarded, service_secret, method, path, body):
    subject, suffix = operation(method, path, body)
    token = access_token(host, forwarded, service_secret)
    user_path = "/admin/realms/jausi/users/" + subject
    status, data = upstream(host, forwarded, "GET", user_path, token)
    if status != 200 or not valid_target(json.loads(data), subject):
        raise ValueError("Support target unavailable")
    status, _ = upstream(
        host, forwarded, method, user_path + suffix, token, body,
        "application/json" if method == "PUT" else None,
    )
    if status != 204:
        raise ValueError("Support operation unacknowledged")


def handler_for(target, gateway_secret, service_secret):
    upstream_host, forwarded = TARGETS[target]

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.0"
        server_version = "JausiSupport"
        sys_version = ""

        def setup(self):
            self.request.settimeout(4)
            super().setup()

        def log_message(self, *_):
            # Neither user identifiers, request data, credentials nor upstream errors are logged.
            pass

        def reply(self, status):
            self.send_response(status)
            self.send_header("Content-Length", "0")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()

        def do_GET(self):
            self.reply(405)

        def do_DELETE(self):
            self.reply(405)

        def do_PUT(self):
            self.mutate()

        def do_POST(self):
            self.mutate()

        def mutate(self):
            credentials = self.headers.get_all("Authorization", [])
            if len(credentials) != 1 or not hmac.compare_digest(
                credentials[0].encode("utf-8"), ("Bearer " + gateway_secret).encode("ascii")
            ):
                self.reply(401)
                return
            lengths = self.headers.get_all("Content-Length", [])
            if (self.headers.get_all("Transfer-Encoding") or len(lengths) != 1
                    or not re.fullmatch(r"(?:0|[1-9][0-9]?)", lengths[0])):
                self.reply(400)
                return
            size = int(lengths[0])
            if size > 17:
                self.reply(400)
                return
            try:
                payload = self.rfile.read(size)
                if len(payload) != size:
                    raise ValueError("Incomplete body")
                operation(self.command, self.path, payload)
            except (ValueError, OSError):
                self.reply(400)
                return
            try:
                support_operation(upstream_host, forwarded, service_secret, self.command, self.path, payload)
            except (ValueError, OSError, KeyError, TypeError, http.client.HTTPException):
                self.reply(502)
                return
            self.reply(204)

    return Handler


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in TARGETS:
        return 1
    try:
        credentials = json.loads(Path("/run/jausi-support/credentials.json").read_bytes())
        gateway, service = credentials["gateway"], credentials["service"]
        if not SECRET.fullmatch(gateway) or not SECRET.fullmatch(service) or gateway == service:
            raise ValueError("Invalid credentials")
        with ThreadingHTTPServer(("0.0.0.0", 8080), handler_for(sys.argv[1], gateway, service)) as server:
            server.serve_forever()
    except (ValueError, OSError, KeyError, TypeError):
        print("Support interface unavailable", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
