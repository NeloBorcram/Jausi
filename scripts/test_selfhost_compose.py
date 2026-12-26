"""Contract checks for the additive, private standalone deployment."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

import yaml


ROOT = Path(__file__).resolve().parents[1]
COMPOSE = ROOT / "compose.selfhost.yml"
EXAMPLE = ROOT / ".env.example"
# This generated test value is never used by a deployed instance.
TEST_DB_PASSWORD = "selfhost-compose-contract-test-only"


class SelfHostComposeTest(unittest.TestCase):
    def config(self):
        return yaml.safe_load(COMPOSE.read_text())

    def test_isolated_app_and_database_with_persistent_storage(self):
        config = self.config()
        services = config["services"]
        self.assertEqual(set(services), {"app", "db"})
        app, db = services["app"], services["db"]
        self.assertNotIn("ports", db)
        self.assertNotIn("network_mode", app)
        self.assertNotIn("network_mode", db)
        self.assertFalse(any(network and network.get("external") for network in config.get("networks", {}).values()))
        self.assertEqual(db["volumes"], ["jausi-selfhost-db:/var/lib/postgresql/data"])
        self.assertIn("jausi-selfhost-db", config["volumes"])
        self.assertEqual(app["depends_on"]["db"]["condition"], "service_healthy")
        self.assertIn("healthcheck", db)
        self.assertEqual(app["restart"], "unless-stopped")
        self.assertEqual(db["restart"], "unless-stopped")
        self.assertIn("build", app)
        self.assertEqual(app["environment"]["SPRING_DATASOURCE_URL"], "jdbc:postgresql://db:5432/jausi")

    def test_local_account_auth_is_explicit_and_credentials_required(self):
        services = self.config()["services"]
        app, db = services["app"], services["db"]
        app_env, db_env = app["environment"], db["environment"]
        self.assertEqual(str(app_env["JAUSI_IDENTITY_ENABLED"]).lower(), "false")
        self.assertNotIn("env_file", app)
        self.assertNotIn("env_file", db)
        self.assertNotIn("SPRING_PROFILES_ACTIVE", app_env)
        self.assertFalse(any(key.startswith("OIDC_") for key in app_env))
        self.assertFalse(any(key.startswith("JAUSI_ADMIN_") for key in app_env))
        self.assertEqual(app_env["SPRING_DATASOURCE_PASSWORD"], db_env["POSTGRES_PASSWORD"])
        self.assertRegex(db_env["POSTGRES_PASSWORD"], r"^\$\{JAUSI_DB_PASSWORD:\?[^}]+\}$")
        self.assertEqual(app_env["SPRING_DATASOURCE_USERNAME"], db_env["POSTGRES_USER"])
        self.assertEqual(app["ports"], ["127.0.0.1:${JAUSI_PORT:-8080}:8080"])

    def test_ci_classifies_standalone_configuration_and_checks_infrastructure_tests(self):
        from scripts.ci_changes import classify

        self.assertTrue(classify(["compose.selfhost.yml"])["infra"])
        self.assertTrue(classify(["scripts/test_selfhost_compose.py"])["infra"])
        workflow = (ROOT / ".github/workflows/app-ci.yml").read_text()
        self.assertIn("unittest discover -s scripts -p 'test_*.py'", workflow)
        self.assertIn("needs.changes.outputs.infra == 'true'", workflow)

    def test_example_does_not_distribute_credentials(self):
        contents = EXAMPLE.read_text().splitlines()
        values = dict(line.split("=", 1) for line in contents if line.strip() and not line.startswith("#"))
        self.assertEqual(values["JAUSI_DB_PASSWORD"], "")
        self.assertEqual(values["JAUSI_PORT"], "8080")
        self.assertFalse(any(key.startswith("OIDC_") for key in values))
        result = subprocess.run(
            ["git", "check-ignore", "--no-index", ".env"], cwd=ROOT, capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0)
        self.assertIn(".env", result.stdout)

    @unittest.skipUnless(shutil.which("docker"), "Docker CLI not available")
    def test_compose_resolves_configuration_and_refuses_unset_or_empty_secret(self):
        # Use a controlled env file rather than an operator's local configuration.
        cmd = ["docker", "compose", "-f", str(COMPOSE), "--env-file"]
        env = {key: value for key, value in os.environ.items() if not key.startswith("JAUSI_")}
        with tempfile.TemporaryDirectory() as temp:
            config_env = Path(temp) / "config.env"
            config_env.write_text(f"JAUSI_DB_PASSWORD={TEST_DB_PASSWORD}\nJAUSI_PORT=18089\n")
            result = subprocess.run(
                [*cmd, str(config_env), "config", "--format", "json"],
                cwd=ROOT, env=env, capture_output=True, text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            services = json.loads(result.stdout)["services"]
            self.assertEqual(services["app"]["ports"][0]["host_ip"], "127.0.0.1")
            self.assertEqual(str(services["app"]["ports"][0]["published"]), "18089")
            self.assertEqual(
                services["app"]["environment"]["SPRING_DATASOURCE_PASSWORD"], TEST_DB_PASSWORD,
            )
            for missing in ("", "JAUSI_DB_PASSWORD=\n"):
                config_env.write_text(missing)
                refused = subprocess.run(
                    [*cmd, str(config_env), "config", "--quiet"],
                    cwd=ROOT, env=env, capture_output=True, text=True,
                )
                self.assertNotEqual(refused.returncode, 0)


if __name__ == "__main__":
    unittest.main()
