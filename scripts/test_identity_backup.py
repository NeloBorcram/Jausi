"""Identity dump contract; no live Docker, database, or credentials involved."""

import importlib.util
import os
import stat
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path


SCRIPT = Path(__file__).resolve().parents[1] / "infra/identity/backup.py"
SPEC = importlib.util.spec_from_file_location("identity_backup", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)

NOW = datetime(2026, 12, 23, 10, 4, 5, tzinfo=timezone.utc)
STAGING = "jausi-staging-identity-identity-db-1"
PRODUCTION = "jausi-production-identity-identity-db-1"
DUMP = b"PGDMP\x00fixture"


class FakeDocker:
    def __init__(self, fail_at=None, empty_dump=False):
        self.fail_at = fail_at
        self.empty_dump = empty_dump
        self.calls = []
        self.options = []

    def __call__(self, args, **kwargs):
        self.calls.append(args)
        self.options.append(kwargs)
        assert kwargs.get("check") is True
        if "pg_dump" in args:
            if not self.empty_dump:
                kwargs["stdout"].write(DUMP)
            if self.fail_at == "dump":
                raise subprocess.CalledProcessError(1, args)
        elif "pg_restore" in args:
            assert kwargs["stdin"].read() == DUMP
            assert kwargs.get("stdout") == subprocess.DEVNULL
            if self.fail_at == "restore":
                raise subprocess.CalledProcessError(1, args)
        else:
            raise AssertionError(f"Unexpected command: {args}")
        return subprocess.CompletedProcess(args, 0)


class IdentityBackupTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.identity_dir = Path(self.temp.name) / "identity"
        self.identity_dir.mkdir(mode=0o700)
        self.backups = self.identity_dir / "backups"

    def assert_no_artifacts(self):
        if self.backups.exists():
            self.assertEqual(list(self.backups.iterdir()), [])

    def test_publishes_private_verified_staging_archive(self):
        fake = FakeDocker()
        result = MODULE.backup(self.identity_dir, STAGING, NOW, fake)
        self.assertEqual(result, self.backups / "identity-20261223T100405Z.dump")
        self.assertEqual(result.read_bytes(), DUMP)
        self.assertEqual(stat.S_IMODE(result.stat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(self.backups.stat().st_mode), 0o700)
        self.assertEqual(fake.calls, [
            ["docker", "exec", STAGING, "pg_dump", "-U", "keycloak", "-Fc", "identity"],
            ["docker", "exec", "-i", STAGING, "pg_restore", "-l"],
        ])
        self.assertEqual(list(self.backups.iterdir()), [result])

    def test_production_uses_its_own_container_and_preserves_existing_backups(self):
        self.backups.mkdir(mode=0o700)
        old = self.backups / "identity-20261222T100405Z.dump"
        old.write_bytes(b"old archive")
        fake = FakeDocker()
        result = MODULE.backup(self.identity_dir, PRODUCTION, NOW, fake)
        self.assertEqual(result.read_bytes(), DUMP)
        self.assertEqual(old.read_bytes(), b"old archive")
        self.assertEqual(set(self.backups.iterdir()), {old, result})
        self.assertEqual(fake.calls[0][2], PRODUCTION)
        self.assertEqual(fake.calls[1][3], PRODUCTION)

    def test_collision_never_overwrites_or_deletes_existing_archive(self):
        self.backups.mkdir(mode=0o700)
        old = self.backups / "identity-20261223T100405Z.dump"
        old.write_bytes(b"existing archive")
        try:
            result = MODULE.backup(self.identity_dir, STAGING, NOW, FakeDocker())
        except FileExistsError:
            self.assertEqual(list(self.backups.iterdir()), [old])
        else:
            self.assertNotEqual(result, old)
            self.assertEqual(result.read_bytes(), DUMP)
            self.assertEqual(set(self.backups.iterdir()), {old, result})
        self.assertEqual(old.read_bytes(), b"existing archive")

    def test_failed_dump_removes_partial_artifact_and_never_validates_it(self):
        fake = FakeDocker(fail_at="dump")
        with self.assertRaises((subprocess.CalledProcessError, RuntimeError)):
            MODULE.backup(self.identity_dir, STAGING, NOW, fake)
        self.assert_no_artifacts()
        self.assertEqual(len(fake.calls), 1)

    def test_failed_restore_listing_never_publishes_dump(self):
        fake = FakeDocker(fail_at="restore")
        with self.assertRaises((subprocess.CalledProcessError, RuntimeError)):
            MODULE.backup(self.identity_dir, PRODUCTION, NOW, fake)
        self.assert_no_artifacts()
        self.assertEqual(len(fake.calls), 2)

    def test_unrelated_container_is_rejected_without_docker_commands(self):
        fake = FakeDocker()
        with self.assertRaises(ValueError):
            MODULE.backup(self.identity_dir, "unrelated-postgres-1", NOW, fake)
        self.assertEqual(fake.calls, [])
        self.assert_no_artifacts()

    def test_symlink_backup_directory_is_not_followed(self):
        outside = Path(self.temp.name) / "outside"
        outside.mkdir(mode=0o700)
        os.symlink(outside, self.backups, target_is_directory=True)
        fake = FakeDocker()
        with self.assertRaises((ValueError, OSError, RuntimeError)):
            MODULE.backup(self.identity_dir, STAGING, NOW, fake)
        self.assertEqual(list(outside.iterdir()), [])
        self.assertEqual(fake.calls, [])

    def test_timestamp_uses_utc_and_rejects_naive_datetime(self):
        local = datetime(2026, 12, 23, 11, 4, 5,
                         tzinfo=timezone(timedelta(hours=1)))
        result = MODULE.backup(self.identity_dir, STAGING, local, FakeDocker())
        self.assertEqual(result.name, "identity-20261223T100405Z.dump")
        fake = FakeDocker()
        with self.assertRaises(ValueError):
            MODULE.backup(self.identity_dir, STAGING, NOW.replace(tzinfo=None), fake)
        self.assertEqual(fake.calls, [])

    def test_identity_root_symlink_is_not_followed(self):
        alias = Path(self.temp.name) / "alias"
        alias.symlink_to(self.identity_dir, target_is_directory=True)
        fake = FakeDocker()
        with self.assertRaises((ValueError, OSError, RuntimeError)):
            MODULE.backup(alias, STAGING, NOW, fake)
        self.assertFalse(self.backups.exists())
        self.assertEqual(fake.calls, [])

    def test_insecure_backup_directory_mode_is_rejected(self):
        self.backups.mkdir(mode=0o755)
        self.backups.chmod(0o755)
        fake = FakeDocker()
        with self.assertRaises((ValueError, OSError, RuntimeError)):
            MODULE.backup(self.identity_dir, PRODUCTION, NOW, fake)
        self.assert_no_artifacts()
        self.assertEqual(fake.calls, [])

    def test_docker_environment_does_not_inherit_remote_context_or_secrets(self):
        fake = FakeDocker()
        MODULE.backup(self.identity_dir, STAGING, NOW, fake)
        self.assertEqual(len(fake.options), 2)
        for options in fake.options:
            self.assertEqual(set(options["env"]), {"PATH", "HOME"})
            self.assertEqual(options["stderr"], subprocess.DEVNULL)
            self.assertGreater(options["timeout"], 0)

    def test_empty_dump_never_published(self):
        fake = FakeDocker(empty_dump=True)
        with self.assertRaises((ValueError, RuntimeError, subprocess.CalledProcessError)):
            MODULE.backup(self.identity_dir, STAGING, NOW, fake)
        self.assert_no_artifacts()
        self.assertEqual(len(fake.calls), 1)


if __name__ == "__main__":
    unittest.main()
