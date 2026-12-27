#!/usr/bin/env python3
"""Root-only, one-time hosted role and support setup; never print credentials.

Run on the reviewed release under a private administrator SSH session. Each realm
is isolated; existing app configuration is retained on failed health validation.
"""
import argparse
from contextlib import nullcontext
import base64
import fcntl
import http.client
import ipaddress
import json
import os
import re
import secrets
import smtplib
import ssl
import stat
import subprocess
import sys
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import admin_support_proxy as proxy
import backup
import owner_console as ops
import staging_fgap_backport

SUPPORT = "jausi-admin-support"
ROLES = "jausi-admin-roles"
ROLE_NAMES = frozenset({"OWNER", "ADMIN", "MODERATOR", "DEV"})
IMAGE = "python:3.13-alpine"
LABEL = "at.jausi.admin-support"
HERE = Path(__file__).resolve().parent
phase = "preflight"


def uid(value):
    if not isinstance(value, str) or not re.fullmatch(proxy.UUID, value):
        raise ValueError("Invalid resource identity")
    return value


def policy_specs(support_user, role_user, roles):
    support_user, role_user = uid(support_user), uid(role_user)
    if (support_user == role_user or not isinstance(roles, dict)
            or set(roles) != ROLE_NAMES or len(set(roles.values())) != len(ROLE_NAMES)):
        raise ValueError("Invalid service or role separation")
    role_ids = sorted(uid(value) for value in roles.values())
    support_policy, role_policy = "jausi-support-service-policy", "jausi-role-service-policy"
    view_policy = "jausi-writers-view-service-policy"
    # FGAP v2 requires all permissions for the same resource and scope to grant
    # access. Separate view permissions for each writer conflict with each other.
    # One shared, read-only view permission avoids that intersection while the
    # role and support mutation scopes stay strictly disjoint.
    return [
        ("policy/user", dict(name=support_policy, logic="POSITIVE", users=[support_user])),
        ("policy/user", dict(name=role_policy, logic="POSITIVE", users=[role_user])),
        ("policy/user", dict(name=view_policy, logic="POSITIVE", users=[support_user, role_user])),
        ("permission/scope", dict(name="jausi-support-users", resourceType="Users",
                                  scopes=["manage"], policies=[support_policy])),
        ("permission/scope", dict(name="jausi-role-users", resourceType="Users",
                                  scopes=["map-roles"], policies=[role_policy])),
        ("permission/scope", dict(name="jausi-writers-view", resourceType="Users",
                                  scopes=["view"], policies=[view_policy])),
        ("permission/scope", dict(name="jausi-role-mappings", resourceType="Roles",
                                  scopes=["map-role"], resources=role_ids, policies=[role_policy])),
    ]


def settings_for(target, support_secret, role_secret):
    if (target not in proxy.TARGETS or not isinstance(support_secret, str)
            or not isinstance(role_secret, str) or not proxy.SECRET.fullmatch(support_secret)
            or not proxy.SECRET.fullmatch(role_secret) or support_secret == role_secret):
        raise ValueError("Invalid administration credential configuration")
    return {
        "JAUSI_ADMIN_DELEGATED_V0_ENABLED": "true",
        "JAUSI_ADMIN_ACTIONS_ENABLED": "true",
        "JAUSI_ADMIN_ACTIONS_APPROVED": "true",
        "JAUSI_ADMIN_ACTIONS_RETENTION_APPROVED": "true",
        "JAUSI_ADMIN_ACTIONS_SUPPORT_GATEWAY_ENABLED": "true",
        "JAUSI_ADMIN_ACTIONS_ENVIRONMENT": target.upper(),
        "JAUSI_ADMIN_ACTIONS_PROTECTED_STAGING": "true" if target == "staging" else "false",
        "JAUSI_ADMIN_ACTIONS_PRODUCTION_APPROVED": "true" if target == "production" else "false",
        "JAUSI_ADMIN_ACTIONS_SUPPORT_CLIENT_SECRET": support_secret,
        "JAUSI_ADMIN_ROLES_ENABLED": "true",
        "JAUSI_ADMIN_ROLES_APPROVED": "true",
        "JAUSI_ADMIN_ROLES_RETENTION_APPROVED": "true",
        "JAUSI_ADMIN_ROLES_CLIENT_SECRET": role_secret,
    }


def beta_mail_settings(raw):
    """Only copy a valid, existing, purpose-limited Brevo relay configuration."""
    values = {}
    required = {"SMTP_HOST", "SMTP_PORT", "SMTP_FROM", "SMTP_USER", "SMTP_PASSWORD"}
    for line in raw.decode().splitlines():
        # Reject ambiguous dotenv syntax for the keys used by the app. No expansion,
        # quote handling, sourcing a file into a shell, or reading other credentials.
        match = re.match(r"^\s*(?:export\s+)?(SMTP_[A-Z_]+)\s*=", line)
        if not match or match[1] not in required:
            continue
        key = match[1]
        if key in values or not line.startswith(key + "="):
            return {}
        values[key] = line[len(key) + 1:]
    if (set(values) != required
            or values["SMTP_HOST"] != "smtp-relay.brevo.com"
            or values["SMTP_PORT"] != "2525"
            or values["SMTP_FROM"] != "noreply@jausi.at"
            or not re.fullmatch(r"[A-Za-z0-9._%+-]{1,200}@smtp-brevo\.com", values["SMTP_USER"])
            or not re.fullmatch(r"[A-Za-z0-9._~+/-]{20,256}", values["SMTP_PASSWORD"])):
        return {}
    return {
        "JAUSI_BETA_MAIL_ENABLED": "true",
        "JAUSI_BETA_MAIL_HOST": values["SMTP_HOST"],
        "JAUSI_BETA_MAIL_PORT": values["SMTP_PORT"],
        "JAUSI_BETA_MAIL_FROM": values["SMTP_FROM"],
        "JAUSI_BETA_MAIL_USERNAME": values["SMTP_USER"],
        "JAUSI_BETA_MAIL_PASSWORD": values["SMTP_PASSWORD"],
    }


def optional_beta_mail_settings(identity_dir, previous):
    # Respect an intentionally configured/disabled app-specific relay on subsequent runs.
    if any(key.startswith("JAUSI_BETA_MAIL_") for key in previous):
        ops.report("Beta mail: existing app configuration retained")
        return {}
    try:
        # The file belongs to this exact selected realm and is root-only.
        backup.require_private_directory(identity_dir)
        settings = beta_mail_settings(ops.private(identity_dir / ".env"))
    except (ValueError, OSError):
        settings = {}
    if not settings:
        ops.report("Beta mail: skipped; private noreply relay configuration unavailable or invalid")
        return {}
    ops.report("Beta mail: relay configured for application; delivery not tested")
    return settings


def existing_beta_mail_settings(previous):
    """Validate existing explicit settings by the same strict relay policy."""
    if previous.get("JAUSI_BETA_MAIL_ENABLED") != "true":
        return {}
    mapping = {"SMTP_HOST": "HOST", "SMTP_PORT": "PORT", "SMTP_FROM": "FROM",
               "SMTP_USER": "USERNAME", "SMTP_PASSWORD": "PASSWORD"}
    lines = []
    for key, suffix in mapping.items():
        value = previous.get("JAUSI_BETA_MAIL_" + suffix)
        if not isinstance(value, str) or any(c in value for c in "\r\n"):
            return {}
        lines.append(key + "=" + value)
    return beta_mail_settings(("\n".join(lines) + "\n").encode())


def verify_beta_relay(settings):
    """Verify authentication and sender envelope; never submit a recipient or message."""
    if existing_beta_mail_settings(settings) != settings or not settings:
        raise ValueError("Invalid relay configuration")
    with smtplib.SMTP("smtp-relay.brevo.com", 2525, timeout=10) as relay:
        relay.ehlo()
        relay.starttls(context=ssl.create_default_context())
        relay.ehlo()
        relay.login(settings["JAUSI_BETA_MAIL_USERNAME"], settings["JAUSI_BETA_MAIL_PASSWORD"])
        code, _ = relay.mail("noreply@jausi.at")
        if code != 250:
            raise ValueError("Relay did not accept sender")
        code, _ = relay.rset()
        if code != 250:
            raise ValueError("Relay transaction reset failed")


def configure_beta_mail(identity_dir, previous):
    """Mail setup is independent from Keycloak writer provisioning and sends no email."""
    settings = optional_beta_mail_settings(identity_dir, previous)
    effective = settings or existing_beta_mail_settings(previous)
    if not effective:
        ops.report("Beta mail: no enabled valid relay; configuration unchanged")
        return False
    try:
        verify_beta_relay(effective)
    except (OSError, ValueError, smtplib.SMTPException):
        # Do not log provider replies or credentials; never enable a failing relay.
        ops.report("Beta mail: TLS, authentication or sender probe failed; configuration unchanged")
        return False
    ops.report("Beta mail: VPS SMTP TLS, authentication and sender accepted; no message sent")
    if settings:
        ops.activate(settings, previous, patch_settings)
    ops.report("Beta mail: app relay configured; verify delivery with an opted-in beta account")
    return True


def patch_settings(raw, settings):
    """Only these explicit, administrator-authorized settings may be replaced."""
    remaining = dict(settings)
    lines = raw.decode().splitlines(keepends=True)
    for i, line in enumerate(lines):
        match = re.match(r"^\s*(?:export\s+)?([A-Z0-9_]+)\s*=", line)
        if match and match[1] in settings:
            key = match[1]
            if key not in remaining:
                raise ValueError("Duplicate administration setting")
            lines[i] = key + "=" + remaining.pop(key) + "\n"
    return ("".join(lines).rstrip("\n") + "\n"
            + "".join(k + "=" + v + "\n" for k, v in remaining.items())).encode()


def mutate(method, path, payload):
    """Use stdin for representations: no secrets in argv or subprocess output."""
    args = ["docker", "exec", "-i", ops.KC, ops.CLI, method,
            ops.BASE.rstrip("/") + ("/" + path if path else ""),
            "--config", ops.CONFIG, "-f", "-"]
    if method == "update":
        args += ["-n"]
    subprocess.run(args, input=json.dumps(payload).encode(), check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=ops.ENV, timeout=60)


def ensure_client(name, app):
    rows = ops.get("clients", "-q", "clientId=" + name)
    if not rows:
        ops.create("clients", dict(
            clientId=name, enabled=True, protocol="openid-connect", serviceAccountsEnabled=True,
            publicClient=False, implicitFlowEnabled=False, directAccessGrantsEnabled=False,
            standardFlowEnabled=False, fullScopeAllowed=False, authorizationServicesEnabled=False,
        ))
    client_id = ops.client(name)
    cfg = ops.get("clients/" + client_id)
    ops.require(cfg["protocol"] == "openid-connect" and cfg["serviceAccountsEnabled"] is True
                and all(cfg.get(k) is False for k in (
                    "publicClient", "implicitFlowEnabled", "directAccessGrantsEnabled",
                    "standardFlowEnabled", "fullScopeAllowed"))
                and cfg.get("authorizationServicesEnabled", False) is False)
    user = uid(ops.get("clients/" + client_id + "/service-account-user")["id"])
    user_path = "users/" + user
    ops.require(ops.get(user_path + "/groups") == [])
    for other in (ops.client("realm-management"), app):
        # FGAP is authorization policy based; no realm-management privilege in tokens.
        ops.require(ops.get(user_path + "/role-mappings/clients/" + other + "/composite") == [])
    resource, assigned = ops.admin_scope_assignment(client_id)
    if not assigned:
        ops.assign_admin_scope(resource, True)
    secret = ops.get("clients/" + client_id + "/client-secret")["value"]
    ops.require(proxy.SECRET.fullmatch(secret))
    return user, secret


def role_definitions(app):
    definitions = {}
    existing = ops.get(f"clients/{app}/roles", "-q", "max=1000")
    ops.require(isinstance(existing, list) and len(existing) < 1000)
    names = {role["name"] for role in existing}
    for name in sorted(ROLE_NAMES | {"USER"}):
        if name not in names:
            ops.create(f"clients/{app}/roles", dict(name=name, clientRole=True, composite=False))
        role = ops.get(f"clients/{app}/roles/{name}")
        ops.require(role["name"] == name and role["clientRole"] is True
                    and role["containerId"] == app and role["composite"] is False)
        definitions[name] = dict(id=uid(role["id"]), name=name)
    ops.require(len({r["id"] for r in definitions.values()}) == len(definitions))
    return definitions


def provision_policies(app, support_user, role_user, definitions):
    realm = ops.get("")
    ops.require(realm["realm"] == "jausi" and realm["verifyEmail"] is True)
    if realm.get("adminPermissionsEnabled") is not True:
        mutate("update", "", {"adminPermissionsEnabled": True})
        ops.require(ops.get("")["adminPermissionsEnabled"] is True)
    base = "clients/" + ops.client("admin-permissions") + "/authz/resource-server/"
    specs = policy_specs(support_user, role_user,
                         {name: definitions[name]["id"] for name in ROLE_NAMES})
    existing = ops.get(base + "policy", "-q", "first=0", "-q", "max=1000")
    expected = {data["name"] for _, data in specs}
    # This is dedicated v0 automation, not an overwrite of unrelated permissions.
    ops.require(isinstance(existing, list) and len(existing) < 1000
                and {row["name"] for row in existing} <= expected
                and len({row["name"] for row in existing}) == len(existing))
    rows = {row["name"]: row for row in existing}
    for path, data in specs:
        if data["name"] in rows:
            row = rows[data["name"]]
            wanted_type = "user" if path == "policy/user" else "scope"
            ops.require(row["type"] == wanted_type)
            identifier = uid(row["id"])
            mutate("update", base + path + "/" + identifier, {**data, "id": identifier})
        else:
            ops.create(base + path, data)
    after = ops.get(base + "policy", "-q", "first=0", "-q", "max=1000")
    ops.require(len(after) == len(expected) and {row["name"] for row in after} == expected)


def request(ip, method, path, authorization, body=None, content_type=None, port=8080):
    connection = http.client.HTTPConnection(str(ip), port, timeout=15)
    headers = {"Authorization": authorization, "X-Forwarded-Proto": "https",
               "X-Forwarded-Port": "443", "X-Forwarded-Host": ops.HOST}
    if content_type:
        headers["Content-Type"] = content_type
    try:
        connection.request(method, path, body, headers)
        response = connection.getresponse()
        data = response.read(proxy.MAX_JSON + 1)
        ops.require(len(data) <= proxy.MAX_JSON)
        return response.status, data
    finally:
        connection.close()


def token(ip, name, secret):
    auth = "Basic " + base64.b64encode((name + ":" + secret).encode()).decode()
    status, data = request(ip, "POST", "/realms/jausi/protocol/openid-connect/token",
                           auth, b"grant_type=client_credentials", "application/x-www-form-urlencoded")
    ops.require(status == 200)
    value = json.loads(data)["access_token"]
    claims = json.loads(base64.urlsafe_b64decode(value.split(".")[1] + "==="))
    ops.require(claims["azp"] == name and claims["iss"] == "https://" + ops.HOST + "/realms/jausi"
                and not claims.get("resource_access", {}).get("realm-management", {}).get("roles")
                and not claims.get("resource_access", {}).get("jausi", {}).get("roles"))
    aud = claims.get("aud", [])
    ops.require("kc-admin-api" in claims["scope"].split()
                and ("https://" + ops.HOST + "/admin/realms/jausi") in
                ([aud] if isinstance(aud, str) else aud))
    return "Bearer " + value


def private_ip(container, network):
    obj = json.loads(ops.run("docker", "inspect", container))[0]
    ip = ipaddress.ip_address(obj["NetworkSettings"]["Networks"][network]["IPAddress"])
    ops.require(ip.version == 4 and ip.is_private and not ip.is_loopback and not ip.is_link_local)
    return ip


def mounted_private(path):
    info = path.lstat()
    ops.require(stat.S_ISREG(info.st_mode) and info.st_uid == 0
                and info.st_gid == 65532 and stat.S_IMODE(info.st_mode) == 0o440)
    return path.read_bytes()


def store_private(path, data):
    if path.exists() or path.is_symlink():
        mounted_private(path)
    # The parent directory is root-only. The individual file is mounted read-only
    # to the isolated process whose sole group is 65532.
    import tempfile
    fd, temp = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
            os.fchown(stream.fileno(), 0, 65532)
            os.fchmod(stream.fileno(), 0o440)
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)


def healthy_gateway(name):
    for _ in range(10):
        try:
            ip = private_ip(name, ops.EDGE)
            status, _ = request(ip, "POST", "/", "Bearer invalid", b"")
            if status == 401:
                return ip
        except (ValueError, KeyError, OSError, subprocess.SubprocessError, http.client.HTTPException):
            pass
        time.sleep(1)
    raise ValueError("Private support interface unavailable")


def setup_gateway(target, identity_dir, service_secret):
    directory = identity_dir / "admin-support"
    directory.mkdir(mode=0o700, exist_ok=True)
    backup.require_private_directory(directory)
    credentials = directory / "credentials.json"
    gateway_script = directory / "admin_support_proxy.py"
    if credentials.exists():
        existing_credentials = mounted_private(credentials)
        existing = json.loads(existing_credentials)
        gateway_secret = existing["gateway"]
        ops.require(proxy.SECRET.fullmatch(gateway_secret) and gateway_secret != service_secret)
    else:
        existing_credentials = b""
        gateway_secret = secrets.token_urlsafe(32)
    new_credentials = json.dumps(dict(gateway=gateway_secret, service=service_secret)).encode()
    source = (HERE / gateway_script.name).read_bytes()
    name = "jausi-" + target + "-admin-support"
    existing_names = ops.run("docker", "ps", "-a", "--format", "{{.Names}}").decode().splitlines()
    if name in existing_names:
        before = json.loads(ops.run("docker", "inspect", name))[0]
        ops.require(before["Config"]["Labels"].get(LABEL) == target
                    and set(before["NetworkSettings"]["Networks"]) == {ops.EDGE})
        cfg, host = before["Config"], before["HostConfig"]
        mounts = {(mount["Source"], mount["Destination"], mount["RW"]) for mount in before["Mounts"]}
        ops.require(cfg["User"] == "65532:65532" and host["ReadonlyRootfs"] is True
                    and "ALL" in host["CapDrop"] and not host.get("PortBindings")
                    and not host["Privileged"] and mounts == {
                        (str(credentials), "/run/jausi-support/credentials.json", False),
                        (str(gateway_script), "/run/jausi-support/admin_support_proxy.py", False)})
        if existing_credentials == new_credentials and mounted_private(gateway_script) == source:
            if not before["State"]["Running"]:
                ops.run("docker", "start", name)
            return gateway_secret, healthy_gateway(name)
        # Replacing a support interface does not change application identity data.
        ops.run("docker", "rm", "-f", name)
    else:
        # Refuse a network alias already claimed by a distinct container.
        network = json.loads(ops.run("docker", "network", "inspect", ops.EDGE))[0]
        for container in network.get("Containers", {}).values():
            obj = json.loads(ops.run("docker", "inspect", container["Name"]))[0]
            ops.require(target + "-admin-support" not in
                        (obj["NetworkSettings"]["Networks"][ops.EDGE].get("Aliases") or []))
    store_private(credentials, new_credentials)
    store_private(gateway_script, source)
    try:
        images = json.loads(ops.run("docker", "image", "inspect", IMAGE))
    except subprocess.SubprocessError:
        ops.run("docker", "pull", IMAGE, timeout=300)
        images = json.loads(ops.run("docker", "image", "inspect", IMAGE))
    image = images[0]["Id"]
    ops.require(re.fullmatch("sha256:[a-f0-9]{64}", image))
    ops.run("docker", "run", "-d", "--name", name, "--label", LABEL + "=" + target,
            "--network", ops.EDGE, "--network-alias", target + "-admin-support",
            "--restart", "unless-stopped", "--read-only", "--cap-drop", "ALL",
            "--security-opt", "no-new-privileges:true", "--pids-limit", "32",
            "--memory", "80m", "--log-driver", "journald", "--user", "65532:65532",
            "--mount", f"type=bind,source={credentials},target=/run/jausi-support/credentials.json,readonly",
            "--mount", f"type=bind,source={gateway_script},target=/run/jausi-support/admin_support_proxy.py,readonly",
            image, "python", "-B", "-u", "/run/jausi-support/admin_support_proxy.py", target)
    return gateway_secret, healthy_gateway(name)


def probe_step(label):
    """Use only fixed, non-sensitive labels; never report payloads or identities."""
    global phase
    phase = "temporary account permission probes: " + label


def probe_request(label, expected, ip, method, path, authorization, body=None, content_type=None):
    probe_step(label)
    status, data = request(ip, method, path, authorization, body, content_type)
    if status not in expected:
        # Keep unexpected bodies, user identities, secrets, and URLs out of logs.
        ops.report("Permission probe " + label + ": HTTP " + str(status)
                   + "; expected " + "/".join(str(code) for code in expected))
        raise ValueError("Unexpected permission probe status")
    return data


def verify_writers(ip, app, definitions, role_token, support_token, gateway_secret, gateway_ip):
    """Use only a temporary disabled account; cleanup even after a failed denial probe."""
    marker = "jausi-setup-probe-" + secrets.token_hex(12) + "@example.invalid"
    probe = None
    try:
        probe_step("create disabled fixture")
        ops.create("users", dict(username=marker, email=marker, enabled=False, emailVerified=False))
        probe_step("find exact fixture")
        matches = ops.get("users", "-q", "username=" + marker, "-q", "exact=true")
        ops.require(len(matches) == 1 and matches[0]["username"] == marker and matches[0]["email"] == marker)
        probe = uid(matches[0]["id"])
        probe_step("fixture is disabled")
        ops.require(ops.get("users/" + probe)["enabled"] is False)
        user = "/admin/realms/jausi/users/" + probe
        mapping = user + "/role-mappings/clients/" + app
        direct = "users/" + probe + "/role-mappings/clients/" + app
        # Both scoped writers need effective view access; check it directly
        # before the gateway obscures an upstream status behind HTTP 502.
        for label, credential in (("role writer view", role_token), ("support writer view", support_token)):
            data = probe_request(label, (200,), ip, "GET", user, credential)
            ops.require(proxy.valid_target(json.loads(data), probe))
        for name in sorted(ROLE_NAMES):
            role = definitions[name]
            payload = json.dumps([role], separators=(",", ":")).encode()
            probe_request("add " + name, (204,), ip, "POST", mapping, role_token, payload, "application/json")
            probe_step("verify added " + name)
            ops.require(any(r["id"] == role["id"] for r in ops.get(direct)))
            probe_request("remove " + name, (204,), ip, "DELETE", mapping, role_token, payload, "application/json")
            probe_step("verify removed " + name)
            ops.require(not any(r["id"] == role["id"] for r in ops.get(direct)))
        forbidden = json.dumps([definitions["USER"]], separators=(",", ":")).encode()
        probe_request("deny USER role", (403,), ip, "POST", mapping, role_token, forbidden, "application/json")
        probe_request("deny role writer status update", (403,), ip, "PUT", user, role_token,
                      b'{"enabled":false}', "application/json")
        # Separate support client must be unable to map a Jausi administrative role.
        role_payload = json.dumps([definitions["ADMIN"]], separators=(",", ":")).encode()
        probe_request("deny support writer ADMIN role", (403,), ip, "POST", mapping, support_token,
                      role_payload, "application/json")
        # Non-Jausi client and realm role mappings are also outside the role client's reach.
        probe_step("find account role fixture")
        account_client = ops.client("account")
        account_role = ops.get(f"clients/{account_client}/roles/view-profile")
        account_payload = json.dumps([dict(id=uid(account_role["id"]), name="view-profile")]).encode()
        probe_request("deny unrelated client role", (403,), ip, "POST",
                      user + "/role-mappings/clients/" + account_client, role_token, account_payload, "application/json")
        probe_step("find realm role fixture")
        realm_role = ops.get("roles/offline_access")
        realm_payload = json.dumps([dict(id=uid(realm_role["id"]), name="offline_access")]).encode()
        probe_request("deny realm role", (403,), ip, "POST", user + "/role-mappings/realm",
                      role_token, realm_payload, "application/json")
        bearer = "Bearer " + gateway_secret
        probe_request("gateway enable", (204,), gateway_ip, "PUT", user, bearer,
                      b'{"enabled":true}', "application/json")
        probe_step("verify enabled fixture")
        ops.require(ops.get("users/" + probe)["enabled"] is True)
        probe_request("gateway logout", (204,), gateway_ip, "POST", user + "/logout", bearer, b"")
        probe_request("gateway disable", (204,), gateway_ip, "PUT", user, bearer,
                      b'{"enabled":false}', "application/json")
        probe_step("verify disabled fixture")
        ops.require(ops.get("users/" + probe)["enabled"] is False)
        for label, method, path, body in (("deny gateway delete", "DELETE", user, b""),
                                          ("deny gateway password reset", "PUT", user + "/reset-password",
                                           b'{"enabled":false}'),
                                          ("deny gateway role mapping", "POST", mapping, b""),
                                          ("deny gateway token request", "POST",
                                           "/realms/jausi/protocol/openid-connect/token", b"")):
            probe_request(label, (400, 405), gateway_ip, method, path, bearer, body)
    finally:
        if not probe:
            # Even a failed create/lookup can have committed. Only delete an exact
            # match for our fresh high-entropy marker, never an ambiguous account.
            try:
                matches = ops.get("users", "-q", "username=" + marker, "-q", "exact=true")
                if len(matches) == 1 and matches[0]["username"] == marker and matches[0]["email"] == marker:
                    probe = uid(matches[0]["id"])
            except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError):
                pass
        try:
            if probe:
                ops.run("docker", "exec", ops.KC, ops.CLI, "delete", ops.BASE + "users/" + probe,
                        "--config", ops.CONFIG)
            else:
                ops.report("Temporary probe account cleanup could not be confirmed")
        except (ValueError, OSError, subprocess.SubprocessError):
            ops.report("Temporary probe account cleanup failed")
            raise


def ensure_owner_readiness(previous, app, ip):
    subject = previous.get("JAUSI_ADMIN_OWNER_EXEMPT_SUBJECT", "")
    if subject:
        subject = uid(subject)
        user = ops.get("users/" + subject)
        ops.require(proxy.valid_target(user, subject) and user["enabled"] is True
                    and user.get("emailVerified") is True
                    and any(link.get("identityProvider") == "google" and link.get("userId")
                            for link in ops.get("users/" + subject + "/federated-identity")))
        mapping = ops.get("users/" + subject + "/role-mappings/clients/" + app)
        ops.require(any(row["name"] == "OWNER" for row in mapping))
    else:
        # No inferred owner account; only a verified linked email entered privately.
        email = input("Verified Google email for existing or new " + ops.TARGET + " OWNER: ").strip()
        ops.require(re.fullmatch(r"[^@\s]+@[^@\s]+", email))
        subject = ops.owner(email, app)
    reader_user, reader_secret = ops.ensure_reader()
    ops.require(reader_secret != previous["OIDC_CLIENT_SECRET"])
    ops.verify(str(ip), app, reader_user, reader_secret)
    if not ops.mapper["inspect"](ops.get, app):
        ops.create(f"clients/{app}/protocol-mappers/models",
                   dict(name=ops.mapper["NAME"], protocol="openid-connect",
                        protocolMapper=ops.mapper["MAPPER"], config=ops.mapper["CONFIG"]))
        ops.require(ops.mapper["inspect"](ops.get, app))
    ops.report(ops.TARGET + " verified linked owner and reader")
    return ops.settings_for(app, subject, reader_secret)


def main():
    global phase
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=tuple(proxy.TARGETS))
    parser.add_argument("--revision", required=True)
    parser.add_argument("--mail-only", action="store_true",
                        help="Configure and probe mail without changing identity permissions")
    args = parser.parse_args()
    ops.require(os.geteuid() == 0 and sys.stdin.isatty() and re.fullmatch("[a-f0-9]{40}", args.revision))
    ops.select(args.target)
    os.umask(0o077)
    phase = "release lock and installed revision"
    fd = os.open(ops.LOCK, os.O_RDWR | os.O_NOFOLLOW)
    with os.fdopen(fd, "r+b") as lock:
        info = os.fstat(lock.fileno())
        ops.require(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022)
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        revision, digest = (ops.ROOT / ("staged.release" if ops.STAGING else "release.current")).read_text().split()
        ops.require(revision == args.revision and ops.run("sha256sum", "app.jar").decode().split()[0] == digest)
        with zipfile.ZipFile(ops.ROOT / "app.jar") as jar:
            ops.require(b"jausi.admin.actions.support-gateway-enabled" in
                        jar.read("BOOT-INF/classes/at/jausi/account/StagingAdminActionsConfiguration.class"))
        previous = ops.app_env()
        phase = "app health"
        ops.require(ops.healthy())
        identity_dir, container = backup.ENVIRONMENTS[args.target]
        phase = "independent beta mail setup"
        mail_ready = configure_beta_mail(identity_dir, previous)
        if args.mail_only:
            ops.require(mail_ready)
            return
        if mail_ready:
            previous = ops.app_env()
        kc, env = ops.inspect(ops.KC, f"jausi-{args.target}-identity", args.target + "-keycloak")
        ops.require(env["KC_HOSTNAME"] == "https://" + ops.HOST)
        ip = private_ip(ops.KC, ops.EDGE)
        phase = "identity backup"
        backup.backup(identity_dir, container, datetime.now(timezone.utc))
        ops.report(args.target + " identity backup verified")
        phase = "staging Keycloak backport"
        with staging_fgap_backport.activated() if args.target == "staging" else nullcontext():
            ip = private_ip(ops.KC, ops.EDGE)
            try:
                phase = "private administrator login"
                ops.login()
                phase = "isolated clients and role definitions"
                app = ops.client("jausi")
                ops.require(previous.get("JAUSI_IDENTITY_APPLICATION_CLIENT_UUID", app) == app)
                definitions = role_definitions(app)
                phase = "verified owner and reader"
                owner_settings = ensure_owner_readiness(previous, app, ip)
                reader_secret = owner_settings["JAUSI_IDENTITY_SESSION_CLIENT_SECRET"]
                phase = "isolated writer clients"
                support_user, support_secret = ensure_client(SUPPORT, app)
                role_user, role_secret = ensure_client(ROLES, app)
                ops.require(len({support_secret, role_secret, previous["OIDC_CLIENT_SECRET"],
                                 reader_secret}) == 4)
                phase = "fine-grained permission configuration"
                provision_policies(app, support_user, role_user, definitions)
                phase = "private credential verification"
                role_token = token(ip, ROLES, role_secret)
                support_token = token(ip, SUPPORT, support_secret)
                phase = "private support interface setup"
                gateway_secret, gateway_ip = setup_gateway(args.target, identity_dir, support_secret)
                ops.require(len({gateway_secret, role_secret, support_secret, previous["OIDC_CLIENT_SECRET"],
                                 reader_secret}) == 5)
                phase = "temporary account permission probes"
                verify_writers(ip, app, definitions, role_token, support_token, gateway_secret, gateway_ip)
                ops.report(args.target + " role and support permissions verified")
            finally:
                ops.run("docker", "exec", ops.KC, "rm", "-f", ops.CONFIG)
            phase = "activate approved app configuration"
            # Owner setup retains its existing stricter patch validation: no silent overwrite
            # of an operator's prior subject or reader mapping.
            ops.patch(ops.private(ops.ROOT / "app.env"), owner_settings)
            ops.activate({**owner_settings, **settings_for(args.target, gateway_secret, role_secret)},
                         previous, patch_settings)
            ops.report(args.target + " role and support management configured, app healthy")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, RuntimeError, OSError, KeyError, TypeError, subprocess.SubprocessError,
            AttributeError, IndexError, http.client.HTTPException, zipfile.BadZipFile):
        ops.report("STOP administration setup: " + phase)
        sys.exit(1)
