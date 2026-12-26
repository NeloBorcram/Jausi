"""Verify version consistency and the packaged release's immutable version metadata."""

import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import xml.etree.ElementTree as ET
import zipfile

import yaml


ROOT = Path(__file__).resolve().parents[1]
MAVEN_NS = {"m": "http://maven.apache.org/POM/4.0.0"}
REVISION = "a" * 40
BASELINE = "b" * 40
IDENTITY_HASH = "c" * 64


def boot_jar(path):
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("BOOT-INF/classes/static/index.html", "fixture")
        archive.writestr("META-INF/MANIFEST.MF", "Manifest-Version: 1.0\nMain-Class: org.springframework.boot.loader.launch.JarLauncher\n")


class ReleaseVersionTest(unittest.TestCase):
    def test_application_version_matches_frontend_package_lock_and_backend(self):
        version = (ROOT / "VERSION").read_text().strip()
        self.assertRegex(version, r"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$")
        package = json.loads((ROOT / "frontend/package.json").read_text())
        lock = json.loads((ROOT / "frontend/package-lock.json").read_text())
        pom = ET.parse(ROOT / "backend/pom.xml")
        self.assertEqual(package["version"], version)
        self.assertEqual(lock["version"], version)
        self.assertEqual(lock["packages"][""]["version"], version)
        self.assertEqual(pom.findtext("m:version", namespaces=MAVEN_NS), version)

    def test_jar_finder_supports_legacy_and_new_versions(self):
        from release_artifact import find_app_jar

        with tempfile.TemporaryDirectory() as temp:
            target = Path(temp)
            for version in ("0.0.1-SNAPSHOT", "0.2.0", "0.3.15"):
                with self.subTest(version=version):
                    jar = target / f"jausi-{version}.jar"
                    boot_jar(jar)
                    (target / f"jausi-{version}.jar.original").write_bytes(b"not the packaged jar")
                    self.assertEqual(Path(find_app_jar(target)).resolve(), jar.resolve())
                    jar.unlink()

    def test_jar_finder_fails_closed_for_missing_or_ambiguous_artifacts(self):
        from release_artifact import find_app_jar

        with tempfile.TemporaryDirectory() as temp:
            target = Path(temp)
            (target / "jausi-0.2.0.jar.original").write_bytes(b"not the executable jar")
            with self.assertRaises((ValueError, FileNotFoundError)):
                find_app_jar(target)
            boot_jar(target / "jausi-0.2.0.jar")
            boot_jar(target / "jausi-0.3.0.jar")
            with self.assertRaises(ValueError):
                find_app_jar(target)

    def test_candidate_package_and_n_minus_one_use_version_independent_lookup(self):
        jobs = yaml.safe_load((ROOT / ".github/workflows/app-ci.yml").read_text())["jobs"]
        build = next(step["run"] for step in jobs["build"]["steps"] if step.get("name") == "Create checksummed release and manifest")
        previous = next(step["run"] for step in jobs["compatibility"]["steps"] if "previous-api.jar" in step.get("run", "") and "git worktree add" in step["run"])
        for source in (build, previous):
            self.assertIn("release_artifact.py", source)
            self.assertNotRegex(source, r"jausi-\d+\.\d+\.\d+(?:-SNAPSHOT)?\.jar")

    def test_packaging_step_binds_version_revision_hashes_and_baseline(self):
        jobs = yaml.safe_load((ROOT / ".github/workflows/app-ci.yml").read_text())["jobs"]
        step = next(step["run"] for step in jobs["build"]["steps"] if step.get("name") == "Create checksummed release and manifest")
        version = (ROOT / "VERSION").read_text().strip()
        with tempfile.TemporaryDirectory() as temp:
            fixture = Path(temp)
            (fixture / "backend/target").mkdir(parents=True)
            (fixture / "identity-release").mkdir()
            (fixture / "frontend").mkdir()
            (fixture / "scripts").mkdir()
            for source in ("VERSION", "frontend/package.json", "frontend/package-lock.json", "backend/pom.xml", "scripts/release_artifact.py"):
                shutil.copyfile(ROOT / source, fixture / source)
            jar = fixture / f"backend/target/jausi-{version}.jar"
            boot_jar(jar)
            (fixture / "identity-release/identity-assets-manifest.json").write_text(json.dumps({"sha256": IDENTITY_HASH}))
            result = subprocess.run(["bash", "-c", step], cwd=fixture, env={
                "PATH": "/usr/bin:/bin", "GITHUB_SHA": REVISION,
                "COMPATIBILITY_BASE": BASELINE, "GITHUB_RUN_ID": "42",
                "GITHUB_WORKSPACE": temp,
            }, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            manifest = json.loads((fixture / "release/release-manifest.json").read_text())
            self.assertEqual(manifest["version"], version)
            self.assertEqual(manifest["revision"], REVISION)
            self.assertEqual(manifest["compatibility_base"], BASELINE)
            self.assertEqual(manifest["identity_assets_sha256"], IDENTITY_HASH)
            self.assertEqual(manifest["run_id"], "42")
            self.assertEqual(manifest["sha256"], hashlib.sha256(jar.read_bytes()).hexdigest())
            self.assertEqual((fixture / "release/app.jar").read_bytes(), jar.read_bytes())


if __name__ == "__main__":
    unittest.main()
