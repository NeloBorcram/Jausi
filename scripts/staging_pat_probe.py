#!/usr/bin/env python3
"""Read-only live staging PAT acceptance probe; no credentials printed or persisted."""
import base64
from contextlib import closing
import http.client
import json
import os
import re
import ssl
import sys


def main():
    user = os.environ.get("STAGING_SMOKE_HTTP_USER", "")
    password = os.environ.get("STAGING_SMOKE_HTTP_PASSWORD", "")
    token = os.environ.get("JAUSI_STAGING_PAT", "")
    if not user or ":" in user or not password or not re.fullmatch(r"jp_[A-Za-z0-9_-]{43}", token):
        print("Set staging HTTP Basic credentials and a PAT with only ingredients:read.")
        return 2
    basic = "Basic " + base64.b64encode(f"{user}:{password}".encode()).decode("ascii")

    def get(path, secret):
        with closing(http.client.HTTPSConnection("app-staging.jausi.at", 443,
                                                timeout=15, context=ssl.create_default_context())) as connection:
            connection.request("GET", path, headers={"Authorization": basic,
                                                     "X-Jausi-PAT": secret, "Accept": "application/json"})
            response = connection.getresponse()
            body = response.read(2 * 1024 * 1024 + 1)
            if len(body) > 2 * 1024 * 1024:
                raise ValueError("Response too large")
            return response.status, json.loads(body)

    try:
        cases = [
            ("valid token through Basic proxy", "/api/ingredients", token, 200),
            ("ungranted recipe scope denied", "/api/recipes", token, 403),
            ("own token management denied with PAT", "/api/account/personal-access-tokens", token, 403),
            ("admin role policy denied with PAT", "/api/admin/personal-access-token-policy", token, 403),
            ("admin endpoint denied even with valid token", "/api/admin/personal-access-tokens", token, 403),
            ("invalid token denied", "/api/ingredients", "jp_invalid", 401),
        ]
        for label, path, secret, expected in cases:
            status, body = get(path, secret)
            valid = status == expected and (expected == 200 or
                    body.get("error", {}).get("code") == {401: "UNAUTHENTICATED", 403: "FORBIDDEN"}[expected])
            print(f"{label}: {'PASS' if valid else 'FAIL'} (HTTP {status})")
            if not valid:
                return 1
        return 0
    except (OSError, ValueError, http.client.HTTPException):
        print("Staging PAT acceptance failed; no response contents or credentials logged.")
        return 1


if __name__ == "__main__":
    sys.exit(main())
