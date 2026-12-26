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
        self.approval = self.root / "approved-migration"
        text = text.replace("/etc/jausi/approved-migration", str(self.approval))
        self.script = self.root / "release.sh"
        self.script.write_text(text)
        self.mock("sleep", "exit 0")
        self.mock("df", 'printf "Avail\\n%s\\n" "${MOCK_DISK_KB:-5000000}"')
        self.mock("awk", 'echo "${MOCK_MEMORY_KB:-2000000}"')
        self.mock("backup", 'echo backup >> "$TEST_ROOT/events"\necho "$PWD" >> "$TEST_ROOT/backups"\nexit "${MOCK_BACKUP_FAIL:-0}"')
        self.mock("docker", '''echo "$*" >> "$TEST_ROOT/events"
if [[ "$*" == "compose config --format json" ]]; then
    printf '%s\n' "$MOCK_APP_COMPOSE"
elif [[ "$*" == "compose ps -q app" ]]; then
    echo synthetic-container
elif [[ "$*" == "inspect synthetic-container" ]]; then
    printf '%s\n' "$MOCK_APP_CONTAINER"
fi
if [[ "$*" == *"wget"* ]]; then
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
        (self.prod / "release.current").write_text(f"{REV1} {sha(self.old)}\n")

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

    def promote(self, path=None, rev=REV2, baseline=REV1, **env):
        path = path or self.new
        return self.invoke("production", f"promote {rev} {sha(path)} {baseline}", **env)

    def approve_migration(self, artifact=None, rev=REV2, current=None, mode=0o600):
        artifact = artifact or self.migrated
        current = current or f"{REV1} {sha(self.old)}"
        self.approval.write_text(f"{current}\n{rev} {sha(artifact)}\n")
        self.approval.chmod(mode)

    def assert_ok(self, result):
        self.assertEqual(result.returncode, 0, result.stderr.decode())

    def assert_failed(self, result):
        self.assertNotEqual(result.returncode, 0)

    def test_v0_production_promotion_accepts_exact_append_only_candidate_with_backup(self):
        self.assert_ok(self.stage_artifact(self.migrated))
        request = f"promote-v0 {REV2} {sha(self.migrated)} {REV1}"
        self.assert_failed(self.invoke("stage", request))
        self.assert_ok(self.invoke("production", request))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.migrated))
        self.assertEqual(sha(self.prod / "app.jar.previous"), sha(self.old))
        self.assertIn(str(self.prod), (self.root / "backups").read_text())
        self.assertFalse(self.approval.exists())

    def test_v0_promotion_rejects_stale_baseline_changed_migrations_and_backup_failure(self):
        self.assert_ok(self.stage_artifact(self.migrated))
        self.assert_failed(self.invoke("production", f"promote-v0 {REV2} {sha(self.migrated)} {'c' * 40}"))
        self.assert_failed(self.invoke("production", f"promote-v0 {REV2} {sha(self.migrated)} {REV1}", MOCK_BACKUP_FAIL="1"))
        changed = self.root / "changed-v0.jar"
        jar(changed, "new", {"V1__schema.sql": "select 9"})
        self.assert_ok(self.stage_artifact(changed))
        self.assert_failed(self.invoke("production", f"promote-v0 {REV2} {sha(changed)} {REV1}"))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))

    def test_production_backup_is_fixed_and_cannot_run_with_staging_key(self):
        self.assert_failed(self.invoke("stage", "backup-production"))
        self.assert_ok(self.invoke("production", "backup-production"))
        self.assertEqual((self.root / "backups").read_text().splitlines(), [str(self.prod)])
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))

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

    def test_promotion_rejects_stale_or_missing_compatibility_baseline(self):
        self.assert_ok(self.stage_artifact())
        self.assert_failed(self.promote(baseline="c" * 40))
        self.assert_failed(self.invoke("production", f"promote {REV2} {sha(self.new)}"))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))
        self.assertEqual((self.prod / "release.current").read_text().strip(),
                         f"{REV1} {sha(self.old)}")
        self.assertFalse((self.root / "backups").exists())

    def test_status_reports_verified_revisions_without_mutation(self):
        self.assert_ok(self.stage_artifact())
        before = (self.root / "events").read_text()
        result = self.invoke("production", "status")
        self.assert_ok(result)
        self.assertIn(f"Production: {REV1} {sha(self.old)}", result.stdout.decode())
        self.assertIn(f"Staging: {REV2} {sha(self.new)}", result.stdout.decode())
        self.assertEqual((self.root / "events").read_text(), before)
        self.assertFalse((self.root / "backups").exists())
        self.assert_failed(self.invoke("stage", "status"))
        (self.prod / "app.jar").write_bytes(self.new.read_bytes())
        self.assert_failed(self.invoke("production", "status"))

    def test_promotion_refuses_unknown_baseline_without_creating_manifest(self):
        self.assert_ok(self.stage_artifact())
        (self.prod / "release.current").unlink()
        self.assert_failed(self.promote())
        self.assertFalse((self.prod / "release.current").exists())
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

    def app_only(self, compose_env=None, live_env=None, operation="promote-app-only", artifact=None):
        import json
        command = ["java", "-XX:MaxRAMPercentage=65", "-jar", "/app/app.jar"]
        service = {"command": command, "environment": compose_env or {}}
        config = {"Cmd": command, "Env": live_env or [],
                  "Labels": {"com.docker.compose.project": "jausi-netcup",
                             "com.docker.compose.service": "app"}}
        app = {"Config": config, "State": {"Running": True}}
        return self.invoke("production", f"{operation} {REV2} {sha(artifact or self.new)} {REV1}",
                           MOCK_APP_COMPOSE=json.dumps({"name": "jausi-netcup",
                                                       "services": {"app": service}}),
                           MOCK_APP_CONTAINER=json.dumps([app]))

    def test_app_only_promotes_the_legacy_app(self):
        self.assert_ok(self.stage_artifact())
        self.assert_ok(self.app_only())
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.new))

    def test_app_only_rejects_identity_settings_before_any_backup_or_change(self):
        self.assert_ok(self.stage_artifact())
        for compose, live in (({"OIDC_CLIENT_ID": "jausi"}, None),
                              (None, ["SPRING_PROFILES_ACTIVE=identity"]),
                              (None, ["JAVA_TOOL_OPTIONS=-Dexample=true"])):
            with self.subTest(compose=compose, live=live):
                result = self.app_only(compose, live)
                self.assert_failed(result)
                self.assertIn(b"App-only promotion requires", result.stderr)
                self.assertFalse((self.root / "backups").exists())
                self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))

    def test_existing_oidc_accepts_the_exact_live_and_rendered_identity_settings(self):
        self.assert_ok(self.stage_artifact())
        settings = self.oidc_settings()
        self.assert_ok(self.app_only(settings, [f"{key}={value}" for key, value in settings.items()],
                                     "promote-existing-oidc-app"))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.new))

    def test_existing_oidc_rejects_legacy_drift_and_privileged_flags(self):
        self.assert_ok(self.stage_artifact())
        settings = self.oidc_settings()
        for compose, live in (
            ({}, {}),
            (settings, dict(settings, OIDC_CLIENT_SECRET="different-synthetic-secret")),
            (dict(settings, JAUSI_ADMIN_CONSOLE_ENABLED="true"), dict(settings, JAUSI_ADMIN_CONSOLE_ENABLED="true")),
            (dict(settings, OIDC_ISSUER_URI="https://auth-staging.jausi.at/realms/jausi"),
             dict(settings, OIDC_ISSUER_URI="https://auth-staging.jausi.at/realms/jausi")),
        ):
            with self.subTest(rendered_keys=list(compose), live_keys=list(live)):
                self.assert_failed(self.app_only(compose, [f"{key}={value}" for key, value in live.items()],
                                                 "promote-existing-oidc-app"))
                self.assertFalse((self.root / "backups").exists())
                self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))

    def test_existing_oidc_refuses_schema_changes_even_with_an_approval(self):
        self.assert_ok(self.stage_artifact(self.migrated))
        self.approve_migration()
        settings = self.oidc_settings()
        result = self.app_only(settings, [f"{key}={value}" for key, value in settings.items()],
                               "promote-existing-oidc-app", self.migrated)
        self.assert_failed(result)
        self.assertIn(b"cannot change migrations", result.stderr)
        self.assertTrue(self.approval.exists())
        self.assertFalse((self.root / "backups").exists())

    @staticmethod
    def oidc_settings():
        return {
            "SPRING_PROFILES_ACTIVE": "identity", "OIDC_CLIENT_ID": "jausi",
            "OIDC_CLIENT_SECRET": "synthetic-oidc-secret-for-test",
            "OIDC_ISSUER_URI": "https://auth.jausi.at/realms/jausi",
            "OIDC_REDIRECT_URI": "https://app.jausi.at/login/oauth2/code/keycloak",
        }

    def test_changed_migration_is_not_compatible(self):
        changed = self.root / "changed.jar"
        jar(changed, "new", {"V1__schema.sql": "select 3"})
        self.assert_ok(self.stage_artifact(changed))
        self.approve_migration(changed)
        self.assert_failed(self.promote(changed))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))

    def test_incompatible_rollback_refused(self):
        self.assert_ok(self.stage_artifact(self.migrated))
        self.approve_migration()
        (self.root / "events").unlink()
        self.assert_ok(self.promote(self.migrated))
        events = (self.root / "events").read_text().splitlines()
        self.assertLess(events.index("compose stop app"), events.index("backup"))
        self.assertFalse(self.approval.exists())
        self.assert_failed(self.invoke("production", f"rollback {REV2}"))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.migrated))

    def test_schema_promotion_requires_exact_fresh_private_approval(self):
        self.assert_ok(self.stage_artifact(self.migrated))
        self.assert_failed(self.promote(self.migrated))
        # Neither a different candidate, a different baseline nor public access is accepted.
        self.approve_migration(self.new)
        self.assert_failed(self.promote(self.migrated))
        self.approve_migration(current=f"{REV2} {sha(self.old)}")
        self.assert_failed(self.promote(self.migrated))
        self.approve_migration(mode=0o644)
        self.assert_failed(self.promote(self.migrated))
        self.approve_migration()
        os.utime(self.approval, (1, 1))
        self.assert_failed(self.promote(self.migrated))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))
        self.assertFalse((self.prod / "app.jar.previous").exists())
        self.assertFalse((self.root / "backups").exists())

    def test_approval_is_not_consumed_on_failed_backup(self):
        self.assert_ok(self.stage_artifact(self.migrated))
        self.approve_migration()
        (self.root / "events").unlink()
        self.assert_failed(self.promote(self.migrated, MOCK_BACKUP_FAIL="1"))
        events = (self.root / "events").read_text().splitlines()
        self.assertLess(events.index("compose stop app"), events.index("backup"))
        self.assertGreater(events.index("compose up -d --force-recreate app"), events.index("backup"))
        self.assertTrue(self.approval.exists())
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))

    def test_removed_migration_refused_even_with_approval(self):
        jar(self.old, "old", {"V1__schema.sql": "select 1", "V2__change.sql": "select 2"})
        (self.prod / "app.jar").write_bytes(self.old.read_bytes())
        (self.prod / "app.jar.last-good").write_bytes(self.old.read_bytes())
        (self.prod / "release.current").write_text(f"{REV1} {sha(self.old)}\n")
        self.assert_ok(self.stage_artifact(self.new))
        self.approve_migration(self.new)
        self.assert_failed(self.promote(self.new))
        self.assertEqual(sha(self.prod / "app.jar"), sha(self.old))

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
        self.assertEqual((self.prod / "release.current").read_text().split()[0], REV1)

    def test_failed_migration_retains_backup_and_blocks_automatic_retry(self):
        self.assert_ok(self.stage_artifact(self.migrated))
        self.approve_migration()
        self.assert_failed(self.promote(self.migrated, MOCK_HEALTH_FAIL=sha(self.migrated)))
        self.assertFalse((self.prod / "release.current").exists())
        self.assertEqual(sha(self.prod / "app.jar.previous"), sha(self.old))
        self.assert_failed(self.promote(self.migrated))


if __name__ == "__main__":
    unittest.main()
