"""Exercise release safety rules without Docker, SSH, credentials, or live data."""
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
INFRA = ROOT / "infra/netcup"
REV1 = "a" * 40
REV2 = "b" * 40


def jar(path, content, migrations):
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("BOOT-INF/classes/app", content)
        for name, sql in migrations.items():
            archive.writestr("BOOT-INF/classes/db/migration/" + name, sql)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.prod = self.root / "production"
        self.stage = self.root / "staging"
        self.bin = self.root / "bin"
        for directory in (self.prod, self.stage, self.bin):
            directory.mkdir()
        # Isolate all privileged paths in a copy; exercise the real shell control flow.
        text = (INFRA / "release.sh").read_text()
        text = text.replace("/opt/jausi-netcup", str(self.prod))
        text = text.replace("/opt/jausi-staging", str(self.stage))
        text = text.replace("/run/lock/jausi-release.lock", str(self.root / "lock"))
        text = text.replace("/usr/local/sbin/jausi-backup", str(self.bin / "backup"))
        text = text.replace("/usr/local/sbin/jausi-release-migrations",
                            str(INFRA / "release-migrations.py"))
        self.script = self.root / "release.sh"
        self.script.write_text(text)
        self.mock("sleep", "exit 0")
        self.mock("df", 'printf "Avail\\n%s\\n" "${MOCK_DISK_KB:-5000000}"')
        self.mock("awk", 'echo "${MOCK_MEMORY_KB:-2000000}"')
        self.mock("backup", 'echo "$PWD" >> "$TEST_ROOT/backups"\nexit "${MOCK_BACKUP_FAIL:-0}"')
        self.mock("docker", '''if [[ "$*" == *"wget"* ]]; then
    if [[ "$*" == *"staging-app"* ]]; then app="$TEST_ROOT/staging/app.jar"
    else app="$TEST_ROOT/production/app.jar"; fi
    if [[ "${MOCK_HEALTH_FAIL:-}" == "$(sha256sum "$app" | cut -d' ' -f1)" ]]; then exit 1; fi
fi
exit 0''')
        self.old = self.root / "old.jar"
        self.new = self.root / "new.jar"
        self.migrated = self.root / "migrated.jar"
        jar(self.old, "old", {"V1__schema.sql": "select 1"})
        jar(self.new, "new", {"V1__schema.sql": "select 1"})
        jar(self.migrated, "new", {"V1__schema.sql": "select 1", "V2__change.sql": "select 2"})
        (self.prod / "app.jar").write_bytes(self.old.read_bytes())
        (self.prod / "app.jar.last-good").write_bytes(self.old.read_bytes())

    def mock(self, name, body):
        path = self.bin / name
        path.write_text("#!/bin/bash\n" + body + "\n")
        path.chmod(0o755)

    def invoke(self, mode, header, artifact=None, **extra_env):
        payload = header.encode() + b"\n"
        if artifact:
            payload += artifact.read_bytes()
        env = dict(os.environ, PATH=str(self.bin) + ":" + os.environ["PATH"],
                   TEST_ROOT=str(self.root), **extra_env)
        result = subprocess.run(["bash", str(self.script), mode], input=payload,
                                capture_output=True, env=env, timeout=30)
        return result

    def stage_artifact(self, path=None, rev=REV2, **env):
        path = path or self.new
        return self.invoke("stage", f"{rev} {sha(path)}", path, **env)

    def promote(self, path=None, rev=REV2, **env):
        path = path or self.new
        return self.invoke("production", f"promote {rev} {sha(path)}", **env)

    def assert_ok(self, result):
        self.assertEqual(result.returncode, 0, result.stderr.decode())

    def assert_failed(self, result):
        self.assertNotEqual(result.returncode, 0)

    def test_stage_separate_and_hash_verified(self):
        self.assert_ok(self.stage_artifact())
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))
        self.assertEqual(sha(self.stage / "app.jar"), sha(self.new))
        self.assert_failed(self.invoke("stage", f"{REV1} {'0' * 64}", self.old))
        self.assertEqual((self.stage / "staged.release").read_text().strip(),
                         f"{REV2} {sha(self.new)}")

    def test_stage_capacity_checks_leave_production_untouched(self):
        self.assert_failed(self.stage_artifact(MOCK_MEMORY_KB="1000000"))
        self.assert_failed(self.stage_artifact(MOCK_DISK_KB="1000000"))
        self.assertFalse((self.stage / "staged.release").exists())
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))

    def test_stage_key_cannot_promote(self):
        self.assert_failed(self.invoke("stage", f"promote {REV2} {sha(self.new)}"))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))

    def test_promotion_requires_exact_healthy_candidate(self):
        self.assert_failed(self.promote())
        self.assert_ok(self.stage_artifact())
        self.assert_failed(self.promote(rev=REV1))
        self.assert_failed(self.promote(self.old))
        (self.stage / "app.jar").write_bytes(self.old.read_bytes())
        self.assert_failed(self.promote())
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))

    def test_promote_and_compatible_rollback(self):
        self.assert_ok(self.stage_artifact())
        self.assert_ok(self.promote())
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.new))
        self.assertIn(str(self.prod), (self.root / "backups").read_text())
        self.assert_failed(self.invoke("production", f"rollback {REV1}"))
        self.assert_ok(self.invoke("production", f"rollback {REV2}"))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))
        self.assertEqual(sha(self.stage / "app.jar"), sha(self.new))

    def test_changed_migration_is_not_compatible(self):
        changed = self.root / "changed.jar"
        jar(changed, "new", {"V1__schema.sql": "select 3"})
        self.assert_ok(self.stage_artifact(changed))
        self.assert_ok(self.promote(changed))
        self.assert_failed(self.invoke("production", f"rollback {REV2}"))
        self.assertEqual(sha(self.prod / "app.jar"), sha(changed))

    def test_incompatible_rollback_refused(self):
        self.assert_ok(self.stage_artifact(self.migrated))
        self.assert_ok(self.promote(self.migrated))
        self.assert_failed(self.invoke("production", f"rollback {REV2}"))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.migrated))

    def test_failed_stage_not_promotable(self):
        self.assert_failed(self.stage_artifact(MOCK_HEALTH_FAIL=sha(self.new)))
        self.assertFalse((self.stage / "staged.release").exists())
        self.assert_failed(self.promote())

    def test_backup_failure_prevents_promotion(self):
        self.assert_ok(self.stage_artifact())
        self.assert_failed(self.promote(MOCK_BACKUP_FAIL="1"))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))

    def test_failed_promotion_restores_compatible_artifact(self):
        self.assert_ok(self.stage_artifact())
        self.assert_failed(self.promote(MOCK_HEALTH_FAIL=sha(self.new)))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))
        self.assertEqual((self.prod / "release.current").read_text().split()[0], "legacy")

    def test_failed_migration_retains_backup_and_blocks_automatic_retry(self):
        self.assert_ok(self.stage_artifact(self.migrated))
        self.assert_failed(self.promote(self.migrated, MOCK_HEALTH_FAIL=sha(self.migrated)))
        self.assertFalse((self.prod / "release.current").exists())
        self.assertEqual(sha(self.prod / "app.jar.previous"), sha(self.old))
        self.assert_failed(self.promote(self.migrated))


if __name__ == "__main__":
    unittest.main()
