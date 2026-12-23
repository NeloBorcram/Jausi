"""Production identity preparation contract. No running stack or credentials required.

PyYAML is used for parsing compose specifications, not for rendering or executing them.
"""
import json
from pathlib import Path
import re
import subprocess
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[1]
INFRA = ROOT / "infra/identity"


class ProductionIdentityPreparationTest(unittest.TestCase):
    def setUp(self):
        self.prod = yaml.safe_load((INFRA / "compose.production.yml").read_text())
        self.stage = yaml.safe_load((INFRA / "compose.staging.yml").read_text())

    def test_isolated_compose_project_and_database(self):
        self.assertEqual("jausi-production-identity", self.prod["name"])
        self.assertNotEqual(self.stage["name"], self.prod["name"])
        services = self.prod["services"]
        self.assertEqual({"production-keycloak", "identity-db"}, set(services))
        db, kc = services["identity-db"], services["production-keycloak"]
        # Compose project-scoped volume; never reuse an externally managed or staging DB.
        self.assertEqual({"identity-data"}, set(self.prod["volumes"]))
        self.assertFalse((self.prod["volumes"]["identity-data"] or {}).get("external"))
        self.assertNotIn("name", self.prod["volumes"]["identity-data"] or {})
        self.assertIn("identity-data:/var/lib/postgresql/data", db["volumes"])
        self.assertEqual(["identity-database"], db["networks"])
        self.assertTrue(self.prod["networks"]["identity-database"]["internal"])
        self.assertFalse(self.prod["networks"]["identity-database"].get("external"))
        self.assertIn("identity-database", kc["networks"])
        for service in services.values():
            self.assertFalse(service.get("ports"), "Identity service must not bind a host port")
        for network in self.prod["networks"].values():
            if network and network.get("external"):
                self.assertIn(network["name"], {"jausi-netcup_frontend", "jausi-production-edge"})

    def test_issuer_redirect_and_passwords_are_production_specific(self):
        env = self.prod["services"]["production-keycloak"]["environment"]
        self.assertEqual("https://auth.jausi.at", env["KC_HOSTNAME"])
        self.assertEqual("app.jausi.at", env["APP_HOST"])
        self.assertEqual("jausi", env["IDENTITY_REALM"])
        self.assertEqual("jausi", env["IDENTITY_CLIENT_ID"])
        self.assertEqual("xforwarded", env["KC_PROXY_HEADERS"])
        for key in ("KC_DB_PASSWORD", "OIDC_CLIENT_SECRET", "SMTP_PASSWORD",
                    "KC_BOOTSTRAP_ADMIN_PASSWORD"):
            self.assertRegex(env[key], r"^\$\{[A-Z_]+:\?")
        self.assertNotIn("GOOGLE_CLIENT_SECRET", env)
        self.assertNotIn("GOOGLE_CLIENT_ID", env)
        self.assertIn("2525", str(env["SMTP_PORT"]))

    def test_realm_template_requires_proof_and_has_exact_redirect(self):
        realm = json.loads((INFRA / "realm.json").read_text())
        self.assertTrue(realm["verifyEmail"])
        self.assertFalse(realm["duplicateEmailsAllowed"])
        clients = realm["clients"]
        self.assertEqual(1, len(clients))
        client = clients[0]
        self.assertFalse(client["publicClient"])
        self.assertFalse(client["implicitFlowEnabled"])
        self.assertFalse(client["directAccessGrantsEnabled"])
        self.assertEqual(["https://${APP_HOST}/login/oauth2/code/keycloak"], client["redirectUris"])
        self.assertEqual("S256", client["attributes"]["pkce.code.challenge.method"])
        self.assertEqual("true", realm["smtpServer"]["starttls"])
        self.assertEqual("false", realm["smtpServer"]["ssl"])

    def test_production_public_proxy_is_allowlisted(self):
        proxy = (INFRA / "auth-production.caddy").read_text()
        self.assertRegex(proxy, r"(?m)^auth\.jausi\.at\s*\{")
        self.assertIn("reverse_proxy production-keycloak:8080", proxy)
        self.assertNotIn("staging-keycloak", proxy)
        self.assertNotIn("STAGING_HTTP_", proxy)
        self.assertNotIn("basic_auth", proxy)
        self.assertRegex(proxy, r"handle\s*\{\s*respond 404")
        self.assertIn("/realms/jausi/.well-known/openid-configuration", proxy)
        self.assertIn("/realms/jausi/protocol/openid-connect/token", proxy)
        self.assertIn("/realms/jausi/login-actions/*", proxy)
        for line in proxy.splitlines():
            if re.search(r"(^\s*\S+\s+path\s|^\s*handle\s+/)", line):
                self.assertNotRegex(line, r"/admin(?:/|\s|$)|/realms/master|/realms/\*|/realms/jausi/\*")

    def test_secrets_example_has_no_secret_and_bootstrap_is_syntax_valid(self):
        sample = dict(
            line.split("=", 1) for line in (INFRA / "production.env.example").read_text().splitlines()
            if line and not line.startswith("#") and "=" in line
        )
        for field in ("IDENTITY_DB_PASSWORD", "KC_BOOTSTRAP_ADMIN_PASSWORD",
                      "OIDC_CLIENT_SECRET", "SMTP_PASSWORD"):
            self.assertIn(field, sample)
            self.assertEqual("", sample[field])
        bootstrap = INFRA / "bootstrap-production.sh"
        subprocess.run(["bash", "-n", str(bootstrap)], check=True)
        script = bootstrap.read_text()
        self.assertIn("/opt/jausi-production-identity", script)
        self.assertIn("/run/lock/jausi-release.lock", script)
        # No enabling app profile, no data-destructive migration as part of bootstrap.
        self.assertNotIn("SPRING_PROFILES_ACTIVE=identity", script)
        self.assertNotIn("down -v", script)
        self.assertNotIn("volume rm", script)
        # Shared realm template includes Google placeholder; bootstrap must remove it.
        self.assertRegex(script, r"\.pop\([\"']identityProviders[\"']")


if __name__ == "__main__":
    unittest.main()
