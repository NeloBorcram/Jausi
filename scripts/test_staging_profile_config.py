"""Render real Compose config with synthetic data; no containers, live files or network."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
INFRA = ROOT / "infra/netcup"
FLAG = "JAUSI_PROFILE_ENABLED"


class StagingProfileConfigTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        self.stage = self.directory / "stage"
        self.prod = self.directory / "prod"
        for project in (self.stage, self.prod):
            project.mkdir()
            (project / "app.env").write_text("")
            (project / "staging-proxy.env").write_text("")
            (project / ".env").write_text("POSTGRES_PASSWORD=ci-only-db\n")
        shutil.copyfile(INFRA / "compose.staging.yml", self.stage / "compose.yml")
        shutil.copyfile(INFRA / "compose.yml", self.prod / "compose.yml")
        shutil.copyfile(INFRA / "compose.staging-proxy.yml",
                        self.prod / "compose.staging-proxy.yml")

    def render(self, project, *files, flag=None):
        # No inherited Compose settings, credentials or application environment.
        env = {"PATH": os.environ["PATH"], "HOME": str(self.directory)}
        if flag is not None:
            env[FLAG] = flag
        command = ["docker", "compose", "--project-directory", str(project),
                   "--env-file", str(project / ".env")]
        for filename in files:
            command.extend(["-f", str(project / filename)])
        command.extend(["config", "--format", "json"])
        result = subprocess.run(command, cwd=project, env=env, capture_output=True,
                                text=True, timeout=30, check=True)
        return json.loads(result.stdout)["services"]

    def test_staging_defaults_on_without_setting_the_flag(self):
        services = self.render(self.stage, "compose.yml")
        self.assertEqual(services["staging-app"]["environment"][FLAG], "true")
        self.assertNotIn(FLAG, services["postgres"]["environment"])

    def test_explicit_false_in_staging_dotenv_or_process_environment_rolls_back(self):
        (self.stage / ".env").write_text(f"POSTGRES_PASSWORD=ci-only-db\n{FLAG}=false\n")
        services = self.render(self.stage, "compose.yml")
        self.assertEqual(services["staging-app"]["environment"][FLAG], "false")
        (self.stage / ".env").write_text("POSTGRES_PASSWORD=ci-only-db\n")
        services = self.render(self.stage, "compose.yml", flag="false")
        self.assertEqual(services["staging-app"]["environment"][FLAG], "false")

    def test_staging_compose_environment_takes_precedence_over_app_env(self):
        # app.env is the container env_file, not Compose's interpolation source.
        (self.stage / "app.env").write_text(f"{FLAG}=false\n")
        services = self.render(self.stage, "compose.yml")
        self.assertEqual(services["staging-app"]["environment"][FLAG], "true")

    def test_production_compose_and_proxy_overlay_have_no_profile_default(self):
        for files in (("compose.yml",), ("compose.yml", "compose.staging-proxy.yml")):
            with self.subTest(files=files):
                services = self.render(self.prod, *files)
                self.assertNotIn(FLAG, services["app"]["environment"])
                services = self.render(self.prod, *files, flag="true")
                self.assertNotIn(FLAG, services["app"]["environment"])


if __name__ == "__main__":
    unittest.main()
